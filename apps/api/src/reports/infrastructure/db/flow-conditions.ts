import { databaseTimeZone } from '@pesly/shared';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { and, eq, gte, inArray, lt, sql, type SQL } from 'drizzle-orm';
import type { AccessScope } from '../../../shared/access';
import { scopedTo } from '../../../shared/access/infrastructure/drizzle-access-scope';
import type { Database } from '../../../shared/db/client';
import type { FlowWindow } from '../../application/ports/flow-reader';
import { movements, movementTags, tags } from './foreign-relations';
import type { SharedCardSpending } from './shared-expenses';
import { notAGroupPayment } from './spending-rule';

/** The instants are bound as ISO text, so the driver never formats a `Date` in the server zone. */
export const instant = (value: Date) => sql`${value.toISOString()}::timestamptz`;

/** `YYYY-MM` of a timestamp in the user's zone; the zone is a bound parameter. */
export const monthIn = (column: AnyPgColumn, timeZone: string) =>
  sql<string>`to_char(${column} at time zone ${databaseTimeZone(timeZone)}, 'YYYY-MM')`;

/**
 * The conditions every personal flow read shares: the owner, the payer movement of a group expense
 * left out (its share counts instead), and the optional account and tag filters. The tag is
 * compared with `lower()` and always a bound parameter.
 */
export function ownedFlowConditions(
  db: Database,
  scope: AccessScope,
  filters: { accountId?: string | undefined; tag?: string | undefined },
  shared: SharedCardSpending,
): (SQL | undefined)[] {
  return [
    scopedTo(scope, { owner: movements.ownerId }),
    notAGroupPayment(db, shared),
    filters.accountId === undefined ? undefined : eq(movements.accountId, filters.accountId),
    filters.tag === undefined
      ? undefined
      : sql`exists (
          select 1 from ${movementTags}
          join ${tags} on ${tags.id} = ${movementTags.tagId} and ${tags.ownerId} = ${movementTags.ownerId}
          where ${movementTags.movementId} = ${movements.id}
            and ${movementTags.ownerId} = ${movements.ownerId}
            and lower(${tags.name}) = lower(${filters.tag})
        )`,
  ];
}

/**
 * The WHERE of the personal read, in one place: the shared conditions, expense and income only and
 * the window.
 */
export function personalConditions(
  db: Database,
  scope: AccessScope,
  window: FlowWindow,
  shared: SharedCardSpending,
): SQL | undefined {
  return and(
    ...ownedFlowConditions(db, scope, window, shared),
    inArray(movements.type, ['expense', 'income']),
    gte(movements.occurredAt, instant(window.from)),
    lt(movements.occurredAt, instant(window.before)),
  );
}
