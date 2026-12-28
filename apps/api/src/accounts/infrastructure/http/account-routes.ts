import {
  accountIdParamsSchema,
  accountResponseSchema,
  createAccountRequestSchema,
  listAccountsQuerySchema,
  listAccountsResponseSchema,
  renameAccountRequestSchema,
  setAccountBalanceRequestSchema,
  setAccountBalanceResponseSchema,
  setIncludeInAvailableRequestSchema,
} from '@pesly/shared';
import { Router } from 'express';
import type { RouterFactory } from '../../../app';
import {
  OwnerOrGroupMemberAccessPolicy,
  type AccessAction,
  type AccessPolicy,
  type AccessScope,
} from '../../../shared/access';
import { DenyAllGroupMembershipReader } from '../../../shared/access/infrastructure/deny-all-group-membership-reader';
import type { Database } from '../../../shared/db/client';
import type { AuthContext } from '../../../shared/http/auth-context';
import { HttpError } from '../../../shared/http/error-handler';
import { requireVerifiedEmail } from '../../../shared/http/require-verified-email';
import { validate } from '../../../shared/http/validate';
import type { Logger } from '../../../shared/logging/logger';
import type { AccountMovements } from '../../application/ports/account-movements';
import type { BalanceAdjuster } from '../../application/ports/balance-adjuster';
import type { InstallmentDebts } from '../../application/ports/installment-debts';
import { CreateAccount } from '../../application/create-account';
import { DeleteAccount } from '../../application/delete-account';
import { GetAccount } from '../../application/get-account';
import { ListAccounts } from '../../application/list-accounts';
import { RenameAccount } from '../../application/rename-account';
import { SetAccountArchived } from '../../application/set-account-archived';
import { SetAccountBalance } from '../../application/set-account-balance';
import { SetIncludeInAvailable } from '../../application/set-include-in-available';
import { AccountIsCreditCard } from '../../domain/errors';
import { DrizzleAccountRepository } from '../db/drizzle-account-repository';
import type { AccountLinks } from '../../application/ports/account-links';
import { NoLinksAdapter } from '../links/no-links-adapter';
import { NoBalanceAdjusterAdapter } from '../movements/no-balance-adjuster-adapter';
import { NoMovementsAdapter } from '../movements/no-movements-adapter';
import { presentAccount, presentAccountList, presentAdjustment } from './account-presenter';

export interface AccountRoutesOptions {
  db: Database;
  /** Defaults to the adapter that reports no movements (until PRD 03). */
  movements?: AccountMovements;
  /** Defaults to the adapter that reports no links; the credit-cards module provides the real one. */
  links?: AccountLinks;
  /** Defaults to an adapter that fails loudly; the movements module provides the real one. */
  balanceAdjuster?: BalanceAdjuster;
  /** The credit-cards module provides it; without it no installments are counted. */
  installments?: InstallmentDebts;
  /** Required so the audit trail cannot silently disappear. */
  logger: Logger;
}

function scopeOf<A extends AccessAction>(
  policy: AccessPolicy,
  auth: AuthContext | undefined,
  action: A,
): Promise<AccessScope<A>> {
  // requireSession always sets auth before these routes; failing closed keeps that explicit.
  if (!auth) throw new HttpError(401, 'UNAUTHENTICATED');
  return policy.scopeFor(auth, action);
}

/** `/accounts`: requireSession, requireVerifiedEmail, then scoped use cases (see the fixture template). */
export function createAccountRoutes({
  db,
  movements = new NoMovementsAdapter(),
  links = new NoLinksAdapter(),
  balanceAdjuster = new NoBalanceAdjusterAdapter(),
  installments,
  logger,
}: AccountRoutesOptions): RouterFactory {
  const policy = new OwnerOrGroupMemberAccessPolicy(new DenyAllGroupMembershipReader());
  const accounts = new DrizzleAccountRepository(db);
  const createAccount = new CreateAccount({ accounts });
  const getAccount = new GetAccount({ accounts, movements });
  const listAccounts = new ListAccounts({
    accounts,
    movements,
    ...(installments ? { installments } : {}),
  });
  const renameAccount = new RenameAccount({ accounts, movements });
  const setArchived = new SetAccountArchived({ accounts, movements });
  const setIncludeInAvailable = new SetIncludeInAvailable({ accounts, movements });
  const deleteAccount = new DeleteAccount({ accounts, movements, links });

  // Audit lines carry ids only: never the name or any amount.
  const audit = (
    message: string,
    requestId: string,
    auth: AuthContext | undefined,
    id: string,
  ): void => {
    logger.info({ requestId, userId: auth?.userId, accountId: id }, message);
  };

  return ({ requireSession, secondFactorGate }) => {
    const setAccountBalance = new SetAccountBalance({
      accounts,
      adjuster: balanceAdjuster,
      secondFactor: secondFactorGate,
    });
    const router = Router();
    router.use('/accounts', requireSession, requireVerifiedEmail);

    router.post(
      '/accounts',
      validate(
        { body: createAccountRequestSchema, response: accountResponseSchema },
        async ({ body }, { res, auth, requestId }) => {
          const scope = await scopeOf(policy, auth, 'write');
          const created = await createAccount.execute(scope, {
            name: body.name,
            type: body.type,
            currency: body.currency,
            openingBalance: BigInt(body.openingBalance),
            ...(body.includeInAvailable === undefined
              ? {}
              : { includeInAvailable: body.includeInAvailable }),
          });
          audit('account created', requestId, auth, created.id);
          res.status(201).json(presentAccount(created));
        },
      ),
    );

    router.get(
      '/accounts',
      validate(
        { query: listAccountsQuerySchema, response: listAccountsResponseSchema },
        async ({ query }, { res, auth }) => {
          const scope = await scopeOf(policy, auth, 'read');
          const list = await listAccounts.execute(scope, query);
          res.json(presentAccountList(list, query));
        },
      ),
    );

    router.get(
      '/accounts/:id',
      validate(
        { params: accountIdParamsSchema, response: accountResponseSchema },
        async ({ params }, { res, auth }) => {
          const scope = await scopeOf(policy, auth, 'read');
          res.json(presentAccount(await getAccount.execute(scope, params.id)));
        },
      ),
    );

    router.patch(
      '/accounts/:id',
      validate(
        {
          params: accountIdParamsSchema,
          body: renameAccountRequestSchema,
          response: accountResponseSchema,
        },
        async ({ params, body }, { res, auth }) => {
          const scope = await scopeOf(policy, auth, 'write');
          res.json(presentAccount(await renameAccount.execute(scope, params.id, body.name)));
        },
      ),
    );

    router.post(
      '/accounts/:id/balance',
      validate(
        {
          params: accountIdParamsSchema,
          body: setAccountBalanceRequestSchema,
          response: setAccountBalanceResponseSchema,
        },
        async ({ params, body }, { res, auth, requestId }) => {
          const scope = await scopeOf(policy, auth, 'write');
          try {
            const result = await setAccountBalance.execute(scope, {
              accountId: params.id,
              balance: BigInt(body.balance),
              note: body.note,
              secondFactorCode: body.secondFactorCode,
            });
            // Ids only: neither the target, the difference nor the note goes to the log.
            audit('account balance adjusted', requestId, auth, result.account.id);
            res.json({
              account: presentAccount(result.account),
              adjustment: result.adjustment ? presentAdjustment(result.adjustment) : null,
            });
          } catch (error) {
            // The module raises a domain error; the contract of this route answers 422 for a card.
            if (error instanceof AccountIsCreditCard) {
              throw new HttpError(422, 'VALIDATION_FAILED', ['params.id']);
            }
            throw error;
          }
        },
      ),
    );

    router.put(
      '/accounts/:id/include-in-available',
      validate(
        {
          params: accountIdParamsSchema,
          body: setIncludeInAvailableRequestSchema,
          response: accountResponseSchema,
        },
        async ({ params, body }, { res, auth, requestId }) => {
          const scope = await scopeOf(policy, auth, 'write');
          const account = await setIncludeInAvailable.execute(
            scope,
            params.id,
            body.includeInAvailable,
          );
          // The boolean is the only setting value logged; never the name or an amount.
          logger.info(
            {
              requestId,
              userId: auth?.userId,
              accountId: account.id,
              includeInAvailable: body.includeInAvailable,
            },
            'account include-in-available changed',
          );
          res.json(presentAccount(account));
        },
      ),
    );

    for (const [action, archived, message] of [
      ['archive', true, 'account archived'],
      ['unarchive', false, 'account unarchived'],
    ] as const) {
      router.post(
        `/accounts/:id/${action}`,
        validate(
          { params: accountIdParamsSchema, response: accountResponseSchema },
          async ({ params }, { res, auth, requestId }) => {
            const scope = await scopeOf(policy, auth, 'write');
            const account = await setArchived.execute(scope, params.id, archived);
            audit(message, requestId, auth, account.id);
            res.json(presentAccount(account));
          },
        ),
      );
    }

    router.delete(
      '/accounts/:id',
      validate({ params: accountIdParamsSchema }, async ({ params }, { res, auth, requestId }) => {
        const scope = await scopeOf(policy, auth, 'write');
        await deleteAccount.execute(scope, params.id);
        audit('account deleted', requestId, auth, params.id);
        res.sendStatus(204);
      }),
    );

    return router;
  };
}
