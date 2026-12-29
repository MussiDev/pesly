import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RecordSettlement } from '../../src/groups/application/record-settlement';
import { TokenInvalid } from '../../src/groups/domain/errors';
import { DrizzleGroupExpenseRepository } from '../../src/groups/infrastructure/db/drizzle-group-expense-repository';
import { DrizzleGroupSettlementRepository } from '../../src/groups/infrastructure/db/drizzle-group-settlement-repository';
import { createDatabase, type DatabaseConnection } from '../../src/shared/db/client';
import { testDatabaseUrl } from '../helpers/test-database';
import { groupAdminWorld, NOW } from './group-admin-world';

let connection: DatabaseConnection;
let world: ReturnType<typeof groupAdminWorld>;

beforeAll(() => {
  connection = createDatabase(testDatabaseUrl);
  world = groupAdminWorld(connection);
});

afterAll(async () => {
  await connection.pool.end();
});

const day = (n: number) => `2026-10-0${n}T00:00:00Z`;
const LOCK_GROUP = 'select id from groups where id = $1 for update';

/** The status, or the PostgreSQL code of a rejection, so a failure names a deadlock (40P01). */
function outcome(result: PromiseSettledResult<unknown>): string {
  if (result.status === 'fulfilled') return result.status;
  const reason = result.reason as { code?: string; cause?: { code?: string } };
  return reason.cause?.code ?? reason.code ?? String(result.reason);
}

async function threeMembers() {
  const groupId = await world.group();
  const ana = await world.member(groupId, { admin: true, joinedAt: day(1) });
  const bea = await world.member(groupId, { joinedAt: day(2) });
  const caro = await world.member(groupId, { joinedAt: day(3) });
  return { groupId, ana, bea, caro };
}

/** Starts both while the group is locked, the first one queued ahead, then releases the lock. */
async function queued<A, B>(groupId: string, first: () => Promise<A>, second: () => Promise<B>) {
  const [results] = await world.holding(LOCK_GROUP, [groupId], async () => {
    const a = first();
    await world.waiting(1);
    const b = second();
    const settled = Promise.allSettled([a, b]);
    await world.waiting(2);
    return [settled] as const;
  });
  return results;
}

describe('account erasure beside other changes of the group', () => {
  it('leaves an admin when two admins delete their accounts at once', async () => {
    const { groupId, ana, bea, caro } = await threeMembers();
    await connection.pool.query("update group_members set role = 'admin' where id = $1", [bea.id]);

    await queued(
      groupId,
      () => world.erase(ana.userId),
      () => world.erase(bea.userId),
    );

    expect(await world.admins(groupId)).toEqual([caro.id]);
  });

  it('passes on when the member being promoted deletes their account too', async () => {
    const { groupId, ana, bea, caro } = await threeMembers();

    await queued(
      groupId,
      () => world.erase(ana.userId),
      () => world.erase(bea.userId),
    );

    expect(await world.admins(groupId)).toEqual([caro.id]);
  });

  it.each(['erasure first', 'removal first'])(
    'leaves an admin when the successor leaves or is removed at the same time (%s)',
    async (order) => {
      const { groupId, ana, bea, caro } = await threeMembers();
      const erase = () => world.erase(ana.userId);
      const remove = () =>
        world.repository.removeMember({ groupId, memberId: bea.id, leftAt: NOW });

      const results =
        order === 'erasure first'
          ? await queued(groupId, erase, remove)
          : await queued(groupId, remove, erase);

      const admins = await world.admins(groupId);
      // Removing Bea after the promotion is refused: Bea is then the last admin.
      expect(admins).toEqual(order === 'erasure first' ? [bea.id] : [caro.id]);
      expect(results.some((r) => r.status === 'fulfilled')).toBe(true);
    },
  );

  it('answers "not found" instead of failing when the member to promote is being erased', async () => {
    const { groupId, bea } = await threeMembers();

    const pending = await world.holding(
      "update group_members set user_id = null, display_name = 'Former member' where id = $1",
      [bea.id],
      async () => {
        const promotion = world.repository.setAdmin(groupId, bea.id);
        const settled = Promise.allSettled([promotion]);
        await world.waiting(1);
        return [settled] as const;
      },
    );

    expect(await pending[0]).toEqual([{ status: 'fulfilled', value: null }]);
  });

  it('refuses an invitation revoked while its acceptance waited for the group (sad path)', async () => {
    const groupId = await world.group();
    await world.member(groupId, { registered: false });
    const ana = await world.member(groupId, { admin: true });
    const token = await world.invitation(groupId, ana.id);
    const stranger = await world.newUser();

    const client = await connection.pool.connect();
    let outcome: Promise<unknown>;
    try {
      await client.query('begin');
      await client.query(LOCK_GROUP, [groupId]);
      outcome = world.accept(token, stranger).catch((error: unknown) => error);
      await world.waiting(1);
      await client.query('delete from group_invitations where group_id = $1', [groupId]);
      await client.query('update group_members set left_at = now() where id = $1', [ana.id]);
      await client.query('commit');
    } finally {
      client.release();
    }

    expect(await outcome).toBeInstanceOf(TokenInvalid);
    expect(await world.admins(groupId)).toEqual([]);
  });

  /**
   * The write holds the group and its members and stops at the activity log; the erasure starts;
   * then the write goes on to notify the user being erased, which needs their user row.
   */
  async function beside<T>(write: () => Promise<T>, userId: string) {
    const pending = await world.holding(
      'lock table group_activity_log in exclusive mode',
      [],
      async () => {
        const first = write();
        await world.waiting(1);
        const second = world.erase(userId);
        const settled = Promise.allSettled([first, second]);
        await world.waiting(2);
        return [settled] as const;
      },
    );
    return pending[0];
  }

  it('does not deadlock with an expense that notifies the user being erased', async () => {
    const { groupId, ana, bea } = await threeMembers();
    const [category] = await world.repository.listCategories(groupId);
    const expenses = new DrizzleGroupExpenseRepository(
      connection.db,
      { record: () => Promise.reject(new Error('unused')) } as never,
      () => 'notice',
    );

    const results = await beside(
      () =>
        expenses.saveExpense({
          groupId,
          payerMemberId: bea.id,
          createdByMemberId: bea.id,
          amount: 100n,
          currency: 'ARS',
          occurredAt: NOW,
          categoryId: category?.id ?? '',
          description: 'Super',
          splitMode: 'equal',
          shares: [
            { memberId: ana.id, amount: 50n, basisPoints: null },
            { memberId: bea.id, amount: 50n, basisPoints: null },
          ],
          payerMovement: null,
          adoptedMovement: null,
          activity: {
            memberId: bea.id,
            action: 'expense_created',
            createdAt: NOW,
            fromMovement: false,
          },
        }),
      ana.userId,
    );

    expect(results.map(outcome)).toEqual(['fulfilled', 'fulfilled']);
    expect(await world.admins(groupId)).toEqual([bea.id]);
  });

  it('does not deadlock with a settlement that notifies the user being erased', async () => {
    const { groupId, ana, bea } = await threeMembers();
    const settlements = new DrizzleGroupSettlementRepository(connection.db, () => 'notice');

    const results = await beside(
      () =>
        settlements.saveSettlement({
          groupId,
          fromMemberId: bea.id,
          toMemberId: ana.id,
          currency: 'ARS',
          amount: 100n,
          legs: [{ currency: 'ARS', amount: 100n }],
          occurredAt: NOW,
          createdByMemberId: bea.id,
          account: null,
          rate: null,
          consolidation: null,
          activity: { memberId: bea.id, action: 'settlement_created', createdAt: NOW },
        }),
      ana.userId,
    );

    expect(results.map(outcome)).toEqual(['fulfilled', 'fulfilled']);
    expect(await world.admins(groupId)).toEqual([bea.id]);
  });

  it.each(['settlement first', 'erasure first'])(
    'records an identified settlement once beside the other side deleting their account (%s)',
    async (order) => {
      const { groupId, ana, bea } = await threeMembers();
      const id = randomUUID();
      const record = new RecordSettlement({
        groups: world.repository,
        settlements: new DrizzleGroupSettlementRepository(connection.db, () => 'notice'),
        accounts: { isUsable: () => Promise.resolve(false) },
        rates: { latestSell: () => Promise.resolve(null) },
        clock: { now: () => NOW },
      });
      const settle = () =>
        record.execute(
          bea.userId,
          groupId,
          {
            kind: 'single',
            fromMemberId: bea.id,
            toMemberId: ana.id,
            currency: 'ARS',
            amount: '100',
            occurredAt: NOW.toISOString(),
          },
          id,
        );
      const erase = () => world.erase(ana.userId);

      const results =
        order === 'settlement first'
          ? await queued(groupId, settle, erase)
          : await queued(groupId, erase, settle);
      const retry = await settle();

      expect(results.map(outcome)).toEqual(['fulfilled', 'fulfilled']);
      expect(retry).toMatchObject({ id, replayed: true });
      const stored = await connection.pool.query(
        'select id from group_settlements where group_id = $1',
        [groupId],
      );
      expect(stored.rows).toEqual([{ id }]);
    },
  );
});
