import { GROUP_RULE_START } from '@pesly/shared';
import { sql } from 'drizzle-orm';
import { assertIssuedScope, type AccessScope } from '../../../shared/access';
import type { Database } from '../../../shared/db/client';
import type { CardGroupPart, CardGroupParts } from '../../application/ports/card-group-parts';

interface PartRow extends Record<string, unknown> {
  group_id: string;
  group_name: string;
  expense_id: string;
  others: string;
  movement_id: string | null;
  purchase_id: string | null;
  number: number | null;
}

/** Read as SQL: the tables of other modules are not imported here. */
export class DrizzleCardGroupParts implements CardGroupParts {
  constructor(private readonly db: Database) {}

  async ofCard(scope: AccessScope, cardId: string): Promise<CardGroupPart[]> {
    assertIssuedScope(scope);
    const { rows } = await this.db.execute<PartRow>(sql`
      select g.id as group_id, g.name as group_name, e.id as expense_id,
             (e.amount - coalesce(s.amount, 0))::text as others,
             m.id as movement_id, e.installment_purchase_id as purchase_id,
             e.installment_number as number
      from credit_cards c
      join users u on u.id = c.owner_id
      join group_members me on me.user_id = c.owner_id
      join group_expenses e on e.payer_member_id = me.id
      join groups g on g.id = e.group_id
      left join group_expense_shares s on s.expense_id = e.id and s.member_id = me.id
      left join movements m on m.id = e.payer_movement_id and m.owner_id = c.owner_id
        and m.account_id in (c.ars_account_id, c.usd_account_id)
      left join installment_purchases p on p.id = e.installment_purchase_id
        and p.owner_id = c.owner_id and p.card_id = c.id
      where c.id = ${cardId}::uuid and c.owner_id = ${scope.userId}::uuid
        and (p.id is not null
          -- One sent before the rule already left the spending of its owner that day.
          or (m.id is not null and (e.created_at at time zone u.time_zone)::date >= ${GROUP_RULE_START}::date))`);
    return rows.map((row) => ({
      groupId: row.group_id,
      groupName: row.group_name,
      expenseId: row.expense_id,
      othersAmount: BigInt(row.others),
      movementId: row.movement_id,
      installment:
        row.purchase_id === null || row.number === null
          ? null
          : { purchaseId: row.purchase_id, number: row.number },
    }));
  }
}
