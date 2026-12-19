import { dataExportQuerySchema, dataExportResponseSchema } from '@pesly/shared';
import { Router } from 'express';
import type { RouterFactory } from '../../../app';
import { OwnerOrGroupMemberAccessPolicy } from '../../../shared/access';
import { DenyAllGroupMembershipReader } from '../../../shared/access/infrastructure/deny-all-group-membership-reader';
import { HttpError } from '../../../shared/http/error-handler';
import { requireVerifiedEmail } from '../../../shared/http/require-verified-email';
import { validate } from '../../../shared/http/validate';
import type { Logger } from '../../../shared/logging/logger';
import type { ExportMyData } from '../../application/export-my-data';
import { presentDataExport } from './data-export-presenter';

export interface DataExportRoutesOptions {
  /** Required so the audit trail cannot silently disappear. */
  logger: Logger;
  exportMyData: ExportMyData;
}

/** `GET /data-export` (FEAT-018): requireSession, requireVerifiedEmail, then the read-only export. */
export function createDataExportRouter({
  logger,
  exportMyData,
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
          const result = await exportMyData.execute(scope, query.months);
          // Ids and counts only: never an amount, a name or a note (NFR-04).
          logger.info(
            {
              requestId,
              userId: auth.userId,
              months: query.months,
              movements: result.data.movements.length,
            },
            'data export read',
          );
          res.setHeader('Cache-Control', 'no-store');
          res.json(presentDataExport(result));
        },
      ),
    );

    return router;
  };
}
