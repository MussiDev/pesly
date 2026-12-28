import { sql } from 'drizzle-orm';
import { assertIssuedScope, type AccessScope } from '../../../shared/access';
import type { Database } from '../../../shared/db/client';
import type { NetWorthWindow } from '../../application/ports/net-worth-sources';
import type { InstallmentDebtRow } from '../../domain/installment-debt';

interface DebtRow extends Record<string, unknown> {
  purchase_month: string;
  currency: string;
  total: string;
}

/** Installments of purchases made by the last point, grouped by purchase month and currency. */
export class DrizzleInstallmentDebtReader {
  constructor(private readonly db: Database) {}

  async installmentDebtRows(
    scope: AccessScope,
    window: NetWorthWindow,
  ): Promise<InstallmentDebtRow[]> {
    assertIssuedScope(scope);
    const last = window.points[window.points.length - 1];
    if (last === undefined) return [];
    const result = await this.db.execute<DebtRow>(sql`
      select to_char(p.purchased_on, 'YYYY-MM') as purchase_month, p.currency,
             sum(i.amount)::text as total
      from installments i
      join installment_purchases p on p.id = i.purchase_id and p.owner_id = i.owner_id
      where i.owner_id = ${scope.userId}::uuid
        and p.purchased_on <= ${last.date}::date
      group by to_char(p.purchased_on, 'YYYY-MM'), p.currency`);
    return result.rows.map((row) => ({
      purchaseMonth: row.purchase_month,
      currency: row.currency,
      sum: BigInt(row.total),
    }));
  }
}
