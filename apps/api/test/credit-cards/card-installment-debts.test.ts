import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createCardInstallmentDebts } from '../../src/credit-cards';
import { createAccountMovements } from '../../src/movements';
import { createDatabase, type DatabaseConnection } from '../../src/shared/db/client';
import { testDatabaseUrl } from '../helpers/test-database';
import { newCategory, newUserId, readScope } from '../movements/db-fixtures';
import { installmentPurchaseOf } from '../reports/net-worth-fixtures';

let connection: DatabaseConnection;

beforeAll(() => {
  connection = createDatabase(testDatabaseUrl);
});

afterAll(async () => {
  await connection.pool.end();
});

const NOW = new Date('2026-06-15T12:00:00Z');
const debts = () => createCardInstallmentDebts(connection.db, { now: () => NOW });

describe('card installment debts', () => {
  it('owes each installment once: closed statements in the balance, the rest pending', async () => {
    const owner = await newUserId(connection.db);
    const category = await newCategory(connection.pool, owner, 'expense');
    await installmentPurchaseOf(connection.pool, {
      ownerId: owner,
      categoryId: category,
      purchasedOn: '2026-05-10',
      firstPeriod: '2026-05',
      count: 3,
      each: 1000n,
      statements: [
        { period: '2026-05', closingDate: '2026-05-20', dueDate: '2026-06-05' },
        { period: '2026-06', closingDate: '2026-06-20', dueDate: '2026-07-05' },
      ],
    });
    const { rows } = await connection.pool.query<{ id: string }>(
      "select id from accounts where owner_id = $1 and currency = 'ARS'",
      [owner],
    );
    const account = rows[0]?.id ?? '';

    const pending = await debts().totalsByAccount(await readScope(owner));
    const charged = await createAccountMovements(connection.db, () => NOW).sumsByAccount([account]);

    // May closed: it is in the balance. June (open) and July (not stored yet) are pending.
    expect(pending.get(account)).toBe(2000n);
    expect((charged.get(account) ?? 0n) - (pending.get(account) ?? 0n)).toBe(-3000n);
  });

  it('gives nothing to a user without cards (sad path)', async () => {
    const owner = await newUserId(connection.db);

    expect([...(await debts().totalsByAccount(await readScope(owner)))]).toEqual([]);
  });
});
