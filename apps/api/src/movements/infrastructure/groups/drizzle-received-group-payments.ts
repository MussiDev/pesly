import { sql, type SQL } from 'drizzle-orm';
import { assertIssuedScope, type AccessScope } from '../../../shared/access';
import type { Database } from '../../../shared/db/client';
import { localDayRange } from '../../application/local-day-range';
import type { MovementFilterOptions } from '../../application/movement-filter-options';
import type {
  GroupPaymentRow,
  ReceivedGroupPayments,
} from '../../application/ports/received-group-payments';
import type { UserPreferences } from '../../application/ports/user-preferences';

interface PaymentRow extends Record<string, unknown> {
  id: string;
  group_id: string | null;
  group_name: string;
  payer_name: string | null;
  account_id: string;
  currency: 'ARS' | 'USD';
  amount: string;
  occurred_at: string;
}

/** Read as SQL: `request-path.test.ts` keeps this module off other modules' persistence files. */
export class DrizzleReceivedGroupPayments implements ReceivedGroupPayments {
  constructor(
    private readonly db: Database,
    private readonly preferences: UserPreferences,
  ) {}

  async list(
    scope: AccessScope<'read'>,
    options: MovementFilterOptions,
  ): Promise<GroupPaymentRow[]> {
    assertIssuedScope(scope);
    const { type, accountId, categoryId, tag, q, from, to } = options;
    // A payment is income, and has no category or tag to match.
    if ((type !== undefined && type !== 'income') || categoryId !== undefined || tag !== undefined)
      return [];
    const conditions: SQL[] = [];
    if (accountId !== undefined) conditions.push(sql`a.id = ${accountId}::uuid`);
    if (q !== undefined) {
      conditions.push(
        sql`(strpos(lower(g.name), lower(${q})) > 0 or strpos(lower(coalesce(payer.display_name, payer_user.display_name, '')), lower(${q})) > 0)`,
      );
    }
    if (from !== undefined || to !== undefined) {
      const { timeZone } = await this.preferences.find(scope.userId);
      const { occurredFrom, occurredBefore } = localDayRange(from, to, timeZone);
      if (occurredFrom !== undefined) {
        conditions.push(sql`t.occurred_at >= ${occurredFrom.toISOString()}::timestamptz`);
      }
      if (occurredBefore !== undefined) {
        conditions.push(sql`t.occurred_at < ${occurredBefore.toISOString()}::timestamptz`);
      }
    }
    const result = await this.db.execute<PaymentRow>(sql`
      select t.id, case when me.left_at is null then g.id end as group_id, g.name as group_name,
             coalesce(payer.display_name, payer_user.display_name) as payer_name,
             a.id as account_id, t.currency, t.amount::text as amount,
             to_char(t.occurred_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as occurred_at
      from group_members me
      join group_settlements t on t.to_member_id = me.id and t.amount > 0
      join accounts a on a.owner_id = me.user_id and a.id = coalesce(
        t.receiver_account_id, case when t.account_member_id = t.to_member_id then t.account_id end)
      join groups g on g.id = t.group_id
      join group_members payer on payer.id = t.from_member_id
      left join users payer_user on payer_user.id = payer.user_id
      where ${sql.join([sql`me.user_id = ${scope.userId}::uuid`, ...conditions], sql` and `)}
      order by t.occurred_at desc, t.id desc`);
    return result.rows.map((row) => ({
      id: row.id,
      groupId: row.group_id,
      groupName: row.group_name,
      payerName: row.payer_name,
      accountId: row.account_id,
      currency: row.currency,
      amount: BigInt(row.amount),
      occurredAt: new Date(row.occurred_at),
    }));
  }
}
