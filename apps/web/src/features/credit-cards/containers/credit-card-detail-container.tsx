'use client';

import {
  cardDebt,
  type AccountResponse,
  type CreditCardResponse,
  type InstallmentPurchaseResponse,
  type StatementResponse,
} from '@pesly/shared';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button, buttonVariants } from '@/components/ui/button';
import { FoldSection } from '@/components/ui/fold-section';
import { EmptyState } from '@/components/ui/empty-state';
import { Panel } from '@/components/ui/panel';
import { parseMinor } from '@/features/accounts/totals';
import { loadAll } from '@/features/movements/use-movement-form-data';
import { Link, useRouter } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import type { ApiFailure } from '@/lib/api-client';
import { useApiClient } from '@/lib/api-client-provider';
import { onSyncFinished } from '@/lib/sync/sync-events';
import {
  CardDaysForm,
  type CardDaysMessage,
  type CardDaysValues,
} from '../components/card-days-form';
import {
  CreditCardsLoadStateView,
  type CreditCardsLoadState,
} from '../components/credit-cards-load-state';
import { CardLimit } from '../components/card-limit';
import { CardPlasticForm } from '../components/card-plastic-form';
import { CardSummary } from '../components/card-summary';
import { DebitAccountsForm } from '../components/debit-accounts-form';
import { InstallmentPurchaseList } from '../components/installment-purchase-list';
import type { StatementDatesValues } from '../components/statement-dates-form';
import { StatementList } from '../components/statement-list';
import type { UndoTarget } from '../components/undo-payment';
import { CardActivityContainer } from './card-activity-container';
import { RestartCardContainer } from './restart-card-container';
import { StatementExpensesContainer } from './statement-expenses-container';
import { buildPlastic, type CardPlasticErrors, type CardPlasticValues } from '../card-plastic';
import { buildCardUpdate, parseReminderDays } from '../card-reminder-request';
import { parseDay } from '../credit-card-form-errors';
import { buildDebitAccountsRequest, debitCandidates } from '../debit-accounts-request';

/** The API's largest page; the loader keeps asking until `total` is reached. */
const PAGE_SIZE = 100;

type PageState =
  | CreditCardsLoadState
  | { kind: 'notFound' }
  | {
      kind: 'ready';
      card: CreditCardResponse;
      statements: StatementResponse[];
      purchases: InstallmentPurchaseResponse[];
      accounts: AccountResponse[];
      pendingDebt: { ARS: string; USD: string };
      /** Installments by card account id, which the account balances do not hold. */
      pendingInstallments: Readonly<Record<string, string>>;
    };

/** A full catalog path: API errors live in `errors`, the card page ones in `creditCards.detail`. */
type Notice =
  | `errors.${ApiFailure['messageKey']}`
  | 'creditCards.detail.datesInvalid'
  | 'creditCards.detail.refreshFailed'
  | 'creditCards.detail.debitNotSaved';

/** The card page: default days, statements and deletion (FR-05 to FR-08). */
export function CreditCardDetailContainer({
  cardId,
  debitFailed = false,
  openPeriod,
}: {
  cardId: string;
  /** The card was just created, but its automatic debit could not be saved. */
  debitFailed?: boolean;
  /** The month of the statement whose expenses start open. */
  openPeriod?: string | undefined;
}) {
  const api = useApiClient();
  const router = useRouter();
  const t = useTranslations();
  const locale: Locale = useLocale() === 'en' ? 'en' : 'es';
  const [state, setState] = useState<PageState>({ kind: 'loading' });
  const [request, setRequest] = useState(0);
  const [pending, setPending] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>();
  const [daysErrors, setDaysErrors] = useState<
    Partial<Record<keyof CardDaysValues, CardDaysMessage>>
  >({});
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  /** Shown next to the delete button: at the top of the page it would be out of view. */
  const [deleteError, setDeleteError] = useState<ApiFailure['messageKey'] | undefined>();
  const [confirmingPurchaseId, setConfirmingPurchaseId] = useState<string | undefined>();
  const [notice, setNotice] = useState<Notice | undefined>(
    debitFailed ? 'creditCards.detail.debitNotSaved' : undefined,
  );
  const [settlingId, setSettlingId] = useState<string | undefined>();
  const [undoTarget, setUndoTarget] = useState<UndoTarget | undefined>();
  const [undoResult, setUndoResult] = useState<'done' | 'alreadyUndone' | undefined>();
  const [restarted, setRestarted] = useState(false);
  const [plasticErrors, setPlasticErrors] = useState<CardPlasticErrors>({});
  const [plasticSaved, setPlasticSaved] = useState(false);
  const [debitError, setDebitError] = useState<string | undefined>();

  /**
   * Reads the whole page again after a change, keeping what is on screen until the answer arrives.
   * Debt, balances and statements all come from the API: nothing is worked out here.
   */
  const refresh = useCallback(() => {
    setRequest((current) => current + 1);
  }, []);

  // A change queued offline moves the same figures once it is sent.
  useEffect(() => onSyncFinished(refresh), [refresh]);

  useEffect(() => {
    let active = true;
    let pendingInstallments: Readonly<Record<string, string>> = {};
    void Promise.all([
      api.getCreditCard(cardId),
      api.listStatements(cardId),
      api.listInstallmentPurchases(cardId),
      loadAll(async (offset) => {
        const page = await api.listAccounts({
          archived: false,
          limit: PAGE_SIZE,
          ...(offset > 0 ? { offset } : {}),
        });
        if (page.ok) pendingInstallments = page.data.pendingInstallments ?? {};
        return page;
      }),
    ]).then(([card, statements, purchases, accounts]) => {
      if (!active) return;
      if (card.ok && statements.ok && purchases.ok && accounts.ok) {
        setNotice((current) =>
          current === 'creditCards.detail.refreshFailed' ? undefined : current,
        );
        setState({
          kind: 'ready',
          card: card.data,
          statements: statements.data.items,
          purchases: purchases.data.items,
          accounts: accounts.data,
          pendingDebt: purchases.data.pendingDebt,
          pendingInstallments,
        });
        return;
      }
      const failure = [card, statements, purchases, accounts].find(
        (result): result is ApiFailure => !result.ok,
      );
      if (failure === undefined) return;
      if (failure.code === 'UNAUTHENTICATED') router.replace('/sign-in');
      else if (failure.code === 'NOT_FOUND') setState({ kind: 'notFound' });
      else {
        // A page that is already shown stays; only the first read can fail as a whole.
        setNotice('creditCards.detail.refreshFailed');
        setState((current) =>
          current.kind === 'ready' ? current : { kind: 'failed', error: failure.messageKey },
        );
      }
    });
    return () => {
      active = false;
    };
  }, [api, router, cardId, request]);

  /** `true` when the failure was handled here. */
  function handleShared(failure: ApiFailure): boolean {
    if (failure.code === 'UNAUTHENTICATED') {
      router.replace('/sign-in');
      return true;
    }
    if (failure.code === 'NOT_FOUND') {
      setState({ kind: 'notFound' });
      return true;
    }
    return false;
  }

  async function removePurchase(id: string) {
    setPending(true);
    setNotice(undefined);
    const result = await api.deleteInstallmentPurchase(cardId, id);
    setPending(false);
    setConfirmingPurchaseId(undefined);
    if (result.ok) {
      refresh();
    } else if (!handleShared(result)) {
      // The purchase stays listed: nothing was removed.
      setNotice(`errors.${result.messageKey}`);
    }
  }

  async function settle(id: string) {
    setPending(true);
    setNotice(undefined);
    const result = await api.settleStatement(cardId, id);
    setPending(false);
    setSettlingId(undefined);
    // What was paid beyond this statement moves to others, and the debt goes down.
    if (result.ok) refresh();
    else if (!handleShared(result)) setNotice(`errors.${result.messageKey}`);
  }

  /** The same delete the movements screen uses; a payment is an ordinary movement. */
  async function undoPayment(movementId: string) {
    setPending(true);
    setNotice(undefined);
    setUndoResult(undefined);
    const result = await api.deleteMovement(movementId);
    setPending(false);
    // Already gone (404) is what was asked for, done from somewhere else.
    if (result.ok || result.code === 'NOT_FOUND') {
      setUndoTarget(undefined);
      setUndoResult(result.ok ? 'done' : 'alreadyUndone');
      refresh();
    } else if (!handleShared(result)) {
      setNotice(`errors.${result.messageKey}`);
    }
  }

  async function saveStatement(id: string, values: StatementDatesValues) {
    setPending(true);
    setNotice(undefined);
    const result = await api.updateStatement(cardId, id, values);
    setPending(false);
    if (result.ok) {
      const saved = result.data;
      setEditingId(undefined);
      setState((current) =>
        current.kind === 'ready'
          ? {
              ...current,
              statements: current.statements.map((s) => (s.id === saved.id ? saved : s)),
            }
          : current,
      );
      // The new dates can move purchases and payments between the other statements.
      refresh();
    } else if (handleShared(result)) {
      return;
    } else if (result.code === 'VALIDATION_FAILED') {
      setNotice('creditCards.detail.datesInvalid');
    } else {
      // A statement that closed while the form was open: say so and show the current state.
      setNotice(`errors.${result.messageKey}`);
      if (result.code === 'STATEMENT_CLOSED') {
        setEditingId(undefined);
        refresh();
      }
    }
  }

  async function saveDays(values: CardDaysValues) {
    const closingDay = parseDay(values.closingDay);
    const dueDay = parseDay(values.dueDay);
    const reminderDays = parseReminderDays(values.reminderDays);
    if (closingDay === null || dueDay === null || reminderDays === null) {
      setDaysErrors({
        ...(closingDay === null ? { closingDay: 'creditCards.errors.dayInvalid' } : {}),
        ...(dueDay === null ? { dueDay: 'creditCards.errors.dayInvalid' } : {}),
        ...(reminderDays === null
          ? { reminderDays: 'creditCards.errors.reminderDaysInvalid' }
          : {}),
      });
      return;
    }
    if (state.kind !== 'ready') return;
    // Only the changed fields go out, so a reminder-only save never moves the open statements.
    const body = buildCardUpdate(state.card, { closingDay, dueDay, reminderDays });
    setDaysErrors({});
    if (body === null) return;
    setPending(true);
    setNotice(undefined);
    const result = await api.updateCreditCardDays(cardId, body);
    setPending(false);
    const movesDays = body.closingDay !== undefined || body.dueDay !== undefined;
    if (result.ok) {
      const card = result.data;
      setState((current) => (current.kind === 'ready' ? { ...current, card } : current));
      if (movesDays) refresh();
    } else if (handleShared(result)) {
      return;
    } else if (result.code === 'VALIDATION_FAILED') {
      setDaysErrors(
        movesDays
          ? { closingDay: 'creditCards.detail.daysConflict' }
          : { reminderDays: 'creditCards.errors.reminderDaysInvalid' },
      );
    } else {
      setNotice(`errors.${result.messageKey}`);
    }
  }

  async function savePlastic(values: CardPlasticValues) {
    setPlasticSaved(false);
    const { body, errors } = buildPlastic(values, locale);
    setPlasticErrors(errors ?? {});
    if (body === undefined) return;
    setPending(true);
    setNotice(undefined);
    const result = await api.updateCreditCardDays(cardId, body);
    setPending(false);
    if (result.ok) {
      const card = result.data;
      setPlasticSaved(true);
      setState((current) => (current.kind === 'ready' ? { ...current, card } : current));
    } else if (!handleShared(result)) {
      setNotice(`errors.${result.messageKey}`);
    }
  }

  async function saveDebitAccounts(values: { ars: string; usd: string }) {
    setPending(true);
    setDebitError(undefined);
    const result = await api.setCardDebitAccounts(cardId, buildDebitAccountsRequest(values));
    setPending(false);
    if (result.ok) {
      const card = result.data;
      setState((current) => (current.kind === 'ready' ? { ...current, card } : current));
    } else if (!handleShared(result)) {
      // The form stays mounted, so the selection is still the one the user made.
      setDebitError(
        result.code === 'NETWORK'
          ? 'creditCards.detail.debitConnectionNeeded'
          : `errors.${result.messageKey}`,
      );
    }
  }

  async function remove() {
    setPending(true);
    setDeleteError(undefined);
    const result = await api.deleteCreditCard(cardId);
    setPending(false);
    setConfirmingDelete(false);
    if (result.ok) {
      router.push('/cards');
    } else if (!handleShared(result)) {
      setDeleteError(result.messageKey);
    }
  }

  const back = (
    <Link href="/cards" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
      {t('creditCards.detail.back')}
    </Link>
  );

  if (state.kind === 'notFound') {
    return <EmptyState title={t('creditCards.detail.notFound')} action={back} />;
  }
  if (state.kind !== 'ready') {
    return (
      <CreditCardsLoadStateView
        state={state}
        onRetry={() => {
          setState({ kind: 'loading' });
          setRequest((current) => current + 1);
        }}
      />
    );
  }

  const { card, accounts } = state;
  const debt = totalDebtOf(card, accounts, state.pendingInstallments);
  const debitNames = [card.debitArsAccountId, card.debitUsdAccountId].flatMap(
    (id) => accounts.find((account) => account.id === id)?.name ?? [],
  );

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-title">{state.card.name}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/cards/${cardId}/payments/new`}
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
          >
            {t('creditCards.detail.payStatement')}
          </Link>
          <Link
            href={`/cards/${cardId}/installments/new`}
            className={buttonVariants({ variant: 'default', size: 'sm' })}
          >
            {t('creditCards.detail.addPurchase')}
          </Link>
          <Link
            href={`/cards/${cardId}/import`}
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
          >
            {t('creditCards.detail.importStatement')}
          </Link>
          {back}
        </div>
      </div>
      {restarted ? (
        <Alert role="status">
          <AlertDescription className="flex flex-wrap items-center gap-x-3">
            {t('creditCards.restart.done')}
            <Link
              href={`/cards/${cardId}/import`}
              className={buttonVariants({ variant: 'link', size: 'sm' })}
            >
              {t('creditCards.detail.importStatement')}
            </Link>
          </AlertDescription>
        </Alert>
      ) : null}
      {notice ? (
        <Alert variant="destructive">
          <AlertDescription>{t(notice)}</AlertDescription>
        </Alert>
      ) : null}
      {undoResult ? (
        <Alert role="status">
          <AlertDescription>{t(`creditCards.detail.undo.${undoResult}`)}</AlertDescription>
        </Alert>
      ) : null}
      <CardSummary
        card={state.card}
        statements={state.statements}
        pendingDebt={state.pendingDebt}
        totalDebt={debt}
      />
      <div className="grid items-start gap-4 desk:grid-cols-2">
        <CardLimit
          creditLimit={state.card.creditLimit}
          debt={debt?.ARS ?? BigInt(state.pendingDebt.ARS)}
        />
        <CardActivityContainer card={state.card} purchases={state.purchases} />
      </div>
      <section className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-heading">{t('creditCards.detail.statements')}</h2>
          <span className="flex flex-wrap items-center gap-x-3">
            {cardAccounts(state.card, state.statements).map(({ currency, accountId }) => (
              <Link
                key={currency}
                href={`/movements?accountId=${accountId}`}
                className={buttonVariants({ variant: 'link', size: 'sm' })}
              >
                {t('creditCards.detail.purchases', { currency })}
              </Link>
            ))}
          </span>
        </div>
        <StatementList
          cardId={cardId}
          statements={state.statements}
          openPeriod={openPeriod}
          renderExpenses={(statement) => (
            <StatementExpensesContainer
              cardId={cardId}
              statement={statement}
              purchases={state.purchases}
            />
          )}
          editingId={editingId}
          settlingId={settlingId}
          onAskSettle={setSettlingId}
          onSettle={(id) => {
            void settle(id);
          }}
          pending={pending}
          undo={{
            target: undoTarget,
            accountNames: new Map(accounts.map((account) => [account.id, account.name])),
            autoDebit: {
              ARS: card.debitArsAccountId !== null,
              USD: card.debitUsdAccountId !== null,
            },
            onAsk: (target) => {
              setNotice(undefined);
              setUndoResult(undefined);
              setUndoTarget(target);
            },
            onUndo: (movementId) => {
              void undoPayment(movementId);
            },
          }}
          onEdit={(id) => {
            setNotice(undefined);
            setEditingId(id);
          }}
          onCancel={() => {
            setEditingId(undefined);
          }}
          onSave={(id, values) => {
            void saveStatement(id, values);
          }}
        />
      </section>
      <Panel title={t('creditCards.installments.heading')}>
        <InstallmentPurchaseList
          purchases={state.purchases}
          pendingDebt={state.pendingDebt}
          confirmingId={confirmingPurchaseId}
          pending={pending}
          onAskDelete={setConfirmingPurchaseId}
          onCancelDelete={() => {
            setConfirmingPurchaseId(undefined);
          }}
          onDelete={(id) => {
            void removePurchase(id);
          }}
        />
      </Panel>
      <FoldSection
        title={t('creditCards.detail.debitTitle')}
        hint={
          debitNames.length === 0
            ? t('creditCards.detail.debitOff')
            : t('creditCards.detail.debitOn', { accounts: debitNames.join(', ') })
        }
      >
        <DebitAccountsForm
          key={`${state.card.debitArsAccountId ?? ''}-${state.card.debitUsdAccountId ?? ''}`}
          saved={state.card}
          arsOptions={debitOptions(state.accounts, 'ARS', state.card)}
          usdOptions={debitOptions(state.accounts, 'USD', state.card)}
          pending={pending}
          error={debitError}
          onSave={(values) => {
            void saveDebitAccounts(values);
          }}
        />
      </FoldSection>
      <FoldSection
        title={t('creditCards.detail.settings')}
        hint={t('creditCards.detail.settingsHint')}
      >
        <CardPlasticForm
          card={state.card}
          pending={pending}
          errors={plasticErrors}
          saved={plasticSaved}
          onSave={(values) => {
            void savePlastic(values);
          }}
        />
        <CardDaysForm
          key={`${String(state.card.closingDay)}-${String(state.card.dueDay)}-${String(state.card.reminderDays)}`}
          card={state.card}
          pending={pending}
          errors={daysErrors}
          onSave={(values) => {
            void saveDays(values);
          }}
        />
        <Link
          href="/accounts"
          className={buttonVariants({
            variant: 'link',
            size: 'sm',
            className: 'justify-self-start px-4',
          })}
        >
          {t('creditCards.detail.manageAccounts')}
        </Link>
        <section className="grid gap-3 px-4 py-3">
          <RestartCardContainer
            cardId={cardId}
            statements={state.statements}
            onRestarted={() => {
              setNotice(undefined);
              setDeleteError(undefined);
              setRestarted(true);
              refresh();
              window.scrollTo({ top: 0 });
            }}
            onFailure={(failure) => {
              if (!handleShared(failure)) setNotice(`errors.${failure.messageKey}`);
            }}
          />
        </section>
        <section aria-label={t('creditCards.detail.delete')} className="grid gap-3 px-4 pt-3">
          {deleteError ? (
            <Alert variant="destructive">
              <AlertDescription>{t(`errors.${deleteError}`)}</AlertDescription>
            </Alert>
          ) : null}
          {confirmingDelete ? (
            <div className="grid gap-3 rounded-card border border-destructive/40 p-4">
              <p>{t('creditCards.detail.confirmDelete', { name: state.card.name })}</p>
              <div className="flex gap-2">
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={pending}
                  onClick={() => {
                    void remove();
                  }}
                >
                  {t('creditCards.detail.confirm')}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setConfirmingDelete(false);
                  }}
                >
                  {t('creditCards.detail.cancel')}
                </Button>
              </div>
            </div>
          ) : (
            <div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setDeleteError(undefined);
                  setConfirmingDelete(true);
                }}
              >
                {t('creditCards.detail.delete')}
              </Button>
            </div>
          )}
        </section>
      </FoldSection>
    </div>
  );
}

/** The accounts behind the card whose purchases are worth a link: dollars only once there are some. */
function cardAccounts(card: CreditCardResponse, statements: readonly StatementResponse[]) {
  const usesUsd = statements.some((statement) => BigInt(statement.totals.USD) !== 0n);
  return [
    { currency: 'ARS', accountId: card.arsAccountId },
    ...(usesUsd ? [{ currency: 'USD', accountId: card.usdAccountId }] : []),
  ];
}

function debitOptions(
  accounts: AccountResponse[],
  currency: 'ARS' | 'USD',
  card: CreditCardResponse,
) {
  return debitCandidates(accounts, currency, card).map((account) => ({
    id: account.id,
    label: account.name,
  }));
}

/** What the card owes per currency; absent unless both of its accounts were read. */
function totalDebtOf(
  card: CreditCardResponse,
  accounts: readonly AccountResponse[],
  pendingInstallments: Readonly<Record<string, string>>,
): { ARS: bigint; USD: bigint } | undefined {
  const of = (accountId: string): bigint | undefined => {
    const balance = parseMinor(accounts.find((account) => account.id === accountId)?.balance);
    return balance === undefined
      ? undefined
      : cardDebt(parseMinor(pendingInstallments[accountId]) ?? 0n, balance);
  };
  const ARS = of(card.arsAccountId);
  const USD = of(card.usdAccountId);
  return ARS === undefined || USD === undefined ? undefined : { ARS, USD };
}
