import {
  dataExportQuerySchema,
  dataExportResponseSchema,
  recentDataExportsResponseSchema,
  recordDataExportRequestSchema,
} from '@pesly/shared';
import { Router } from 'express';
import type { RouterFactory } from '../../../app';
import { OwnerOrGroupMemberAccessPolicy } from '../../../shared/access';
import { DenyAllGroupMembershipReader } from '../../../shared/access/infrastructure/deny-all-group-membership-reader';
import { HttpError } from '../../../shared/http/error-handler';
import { requireVerifiedEmail } from '../../../shared/http/require-verified-email';
import { validate } from '../../../shared/http/validate';
import type { Logger } from '../../../shared/logging/logger';
import type { ExportMyData } from '../../application/export-my-data';
import type { RecentExports } from '../../application/recent-exports';
import { presentDataExport } from './data-export-presenter';

export interface DataExportRoutesOptions {
  /** Required so the audit trail cannot silently disappear. */
  logger: Logger;
  exportMyData: ExportMyData;
  recentExports: RecentExports;
}

/** `GET /data-export` (FEAT-018): requireSession, requireVerifiedEmail, then the read-only export. */
export function createDataExportRouter({
  logger,
  exportMyData,
  recentExports,
}: DataExportRoutesOptions): RouterFactory {
  const policy = new OwnerOrGroupMemberAccessPolicy(new DenyAllGroupMembershipReader());

  return ({ requireSession }) => {
    const router = Router();
    router.use('/data-export', requireSession, requireVerifiedEmail);

    router.get(
      '/data-export',
      validate(
        { query: dataExportQuerySchema, response: dataExportResponseSchema },
        async ({ query }, { res, auth, requestId }) => {
          // requireSession always sets auth before this route; failing closed keeps that explicit.
          if (!auth) throw new HttpError(401, 'UNAUTHENTICATED');
          const scope = await policy.scopeFor(auth, 'read');
          const result = await exportMyData.execute(
            scope,
            query.from !== undefined && query.to !== undefined
              ? { from: query.from, to: query.to }
              : { months: query.months },
          );
          // Ids and counts only: never an amount, a name or a note (NFR-04).
          logger.info(
            {
              requestId,
              userId: auth.userId,
              months: result.window.months,
              movements: result.data.movements.length,
            },
            'data export read',
          );
          res.setHeader('Cache-Control', 'no-store');
          res.json(presentDataExport(result));
        },
      ),
    );

    router.get(
      '/data-export/recent',
      validate({ response: recentDataExportsResponseSchema }, async (_input, { res, auth }) => {
        if (!auth) throw new HttpError(401, 'UNAUTHENTICATED');
        const scope = await policy.scopeFor(auth, 'read');
        res.setHeader('Cache-Control', 'no-store');
        res.json({ exports: await recentExports.list(scope) });
      }),
    );

    router.post(
      '/data-export/recent',
      validate(
        { body: recordDataExportRequestSchema, response: recentDataExportsResponseSchema },
        async ({ body }, { res, auth, requestId }) => {
          if (!auth) throw new HttpError(401, 'UNAUTHENTICATED');
          const scope = await policy.scopeFor(auth, 'write');
          await recentExports.record(scope, body);
          logger.info({ requestId, userId: auth.userId, format: body.format }, 'export recorded');
          res.status(201).json({ exports: await recentExports.list(scope) });
        },
      ),
    );

    return router;
  };
}
