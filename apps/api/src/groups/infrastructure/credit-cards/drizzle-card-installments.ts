import { addMonths, datesOfPeriod, isStatementClosed, todayInTimeZone } from '@pesly/shared';
import { sql } from 'drizzle-orm';
import type { Database } from '../../../shared/db/client';
import type {
  CardInstallments,
  LockedInstallment,
  SendableInstallment,
} from '../../application/ports/card-installments';
import type { Clock } from '../../application/ports/clock';
import type { PayerTx } from '../movements/drizzle-payer-movement-recorder';

interface InstallmentRow extends Record<string, unknown> {
  amount: string;
  currency: 'ARS' | 'USD';
  period: string;
  closing_day: number;
  due_day: number;
  time_zone: string;
  sent: boolean;
  statements: { period: string; closingDate: string; dueDate: string }[];
}

/** Read as SQL, always with the owner in the same statement. */
export class DrizzleCardInstallments implements CardInstallments<PayerTx> {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
  ) {}

  async find(
    userId: string,
    purchaseId: string,
    number: number,
  ): Promise<SendableInstallment | null> {
    const { rows } = await this.db.execute<InstallmentRow>(sql`
      select i.amount::text as amount, p.currency, i.period, c.closing_day, c.due_day, u.time_zone,
             exists (select 1 from group_expenses e
                     where e.installment_purchase_id = i.purchase_id
                       and e.installment_number = i.number) as sent,
             (select coalesce(json_agg(json_build_object('period', s.period,
                       'closingDate', s.closing_date, 'dueDate', s.due_date)), '[]')
                from credit_card_statements s where s.card_id = c.id) as statements
      from installments i
      join installment_purchases p on p.id = i.purchase_id and p.owner_id = i.owner_id
      join credit_cards c on c.id = p.card_id and c.owner_id = p.owner_id
      join users u on u.id = p.owner_id
      where i.owner_id = ${userId}::uuid and i.purchase_id = ${purchaseId}::uuid
        and i.number = ${number}::int`);
    const [row] = rows;
    if (!row) return null;
    const today = todayInTimeZone(this.clock.now(), row.time_zone);
    const card = { closingDay: row.closing_day, dueDay: row.due_day };
    // The current statement is the one after the last that closed.
    const before = datesOfPeriod(addMonths(row.period, -1), row.statements, card);
    return {
      purchaseId,
      number,
      amount: BigInt(row.amount),
      currency: row.currency,
      due: isStatementClosed(before.closingDate, today),
      sent: row.sent,
    };
  }

  async lock(
    unit: PayerTx,
    userId: string,
    purchaseId: string,
    number: number,
  ): Promise<LockedInstallment | null> {
    // A deletion locks the purchase first, so it waits here and then finds the installment sent.
    const { rows } = await unit.execute<{ amount: string; default_key: string | null }>(sql`
      select i.amount::text as amount, k.default_key
      from installment_purchases p
      join installments i on i.purchase_id = p.id and i.number = ${number}::int
      join categories k on k.id = p.category_id
      where p.id = ${purchaseId}::uuid and p.owner_id = ${userId}::uuid
      for update of p`);
    const [row] = rows;
    return row ? { amount: BigInt(row.amount), categoryDefaultKey: row.default_key } : null;
  }
}
