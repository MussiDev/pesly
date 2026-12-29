import { randomUUID } from 'node:crypto';
import { DEFAULT_CATEGORIES } from '@pesly/shared';
import { DrizzleGroupRepository } from '../../src/groups/infrastructure/db/drizzle-group-repository';
import {
  eraseUserGroups,
  lockUserGroups,
} from '../../src/groups/infrastructure/db/erase-user-groups';
import { DrizzleUserDeletionRepository } from '../../src/identity/infrastructure/db/drizzle-user-deletion-repository';
import type { DatabaseConnection } from '../../src/shared/db/client';
import { newUserId } from '../movements/db-fixtures';

export const NOW = new Date('2026-10-10T12:00:00.000Z');
const IN_A_WEEK = new Date('2026-10-17T12:00:00.000Z');

export interface SeedMember {
  /** A registered member; false seeds a ghost. */
  registered?: boolean;
  admin?: boolean;
  joinedAt?: string;
  leftAt?: string;
  id?: string;
}

export interface SeededMember {
  id: string;
  userId: string;
}

export function groupAdminWorld(connection: DatabaseConnection) {
  const { db, pool } = connection;
  const repository = new DrizzleGroupRepository(db);

  async function group(): Promise<string> {
    const creator = await newUserId(db);
    const { group } = await repository.create({
      name: 'Casa',
      defaultRateType: 'mep',
      creatorUserId: creator,
      categories: DEFAULT_CATEGORIES.filter((c) => c.parentKey === null && c.kind === 'expense')
        .slice(0, 1)
        .map((c) => ({ defaultKey: c.key, name: null, icon: c.icon, color: c.color })),
    });
    // The creator is replaced by the members each test seeds, so their dates are explicit.
    await pool.query('delete from group_members where group_id = $1', [group.id]);
    return group.id;
  }

  async function member(groupId: string, seed: SeedMember = {}): Promise<SeededMember> {
    const registered = seed.registered ?? true;
    const userId = registered ? await newUserId(db) : '';
    const id = seed.id ?? randomUUID();
    await pool.query(
      `insert into group_members (id, group_id, user_id, display_name, role, joined_at, left_at)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [
        id,
        groupId,
        registered ? userId : null,
        registered ? null : 'Pedro',
        seed.admin ? 'admin' : 'member',
        seed.joinedAt ?? '2026-10-01T00:00:00Z',
        seed.leftAt ?? null,
      ],
    );
    return { id, userId };
  }

  async function join(groupId: string, userId: string): Promise<string> {
    const id = randomUUID();
    await pool.query('insert into group_members (id, group_id, user_id) values ($1, $2, $3)', [
      id,
      groupId,
      userId,
    ]);
    return id;
  }

  async function admins(groupId: string): Promise<string[]> {
    const result = await pool.query<{ id: string }>(
      `select id from group_members
        where group_id = $1 and role = 'admin' and left_at is null order by id`,
      [groupId],
    );
    return result.rows.map((row) => row.id);
  }

  const erase = (userId: string) =>
    new DrizzleUserDeletionRepository(db, [eraseUserGroups], [lockUserGroups]).erase({
      userId,
      credentialsVersion: 0,
    });

  async function invitation(groupId: string, memberId: string, expiresAt = IN_A_WEEK) {
    const tokenHash = randomUUID();
    await repository.upsertInvitation({ groupId, memberId, tokenHash, expiresAt });
    return tokenHash;
  }

  async function claimLink(groupId: string, memberId: string) {
    const tokenHash = randomUUID();
    await repository.replaceClaimLink({ groupId, memberId, tokenHash });
    return tokenHash;
  }

  const accept = (tokenHash: string, userId: string) =>
    repository.acceptInvitation({ tokenHash, userId, now: NOW, limit: 50 });

  const claim = (tokenHash: string, userId: string) =>
    repository.claimGhost({ tokenHash, userId, now: NOW });

  /** Resolves once `count` backends of this database are waiting on a lock. */
  async function waiting(count: number): Promise<void> {
    for (let attempt = 0; attempt < 300; attempt += 1) {
      const result = await pool.query<{ n: number }>(
        `select count(*)::int as n from pg_stat_activity
          where datname = current_database() and wait_event_type = 'Lock'`,
      );
      if ((result.rows[0]?.n ?? 0) >= count) return;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error(`Expected ${count} backends waiting on a lock`);
  }

  /** Runs `statement` in a transaction of its own, keeps it open while `work` runs, then commits. */
  async function holding<T>(statement: string, params: unknown[], work: () => Promise<T>) {
    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query(statement, params);
      const pending = await work();
      await client.query('commit');
      return pending;
    } catch (error) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  }

  return {
    repository,
    group,
    member,
    join,
    admins,
    erase,
    invitation,
    claimLink,
    accept,
    claim,
    waiting,
    holding,
    newUser: () => newUserId(db),
  };
}
