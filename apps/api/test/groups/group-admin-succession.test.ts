import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  eraseUserGroups,
  lockUserGroups,
} from '../../src/groups/infrastructure/db/erase-user-groups';
import { TokenInvalid } from '../../src/groups/domain/errors';
import { DrizzleUserDeletionRepository } from '../../src/identity/infrastructure/db/drizzle-user-deletion-repository';
import { createDatabase, type DatabaseConnection } from '../../src/shared/db/client';
import { testDatabaseUrl } from '../helpers/test-database';
import { groupAdminWorld } from './group-admin-world';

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

describe('who administers a group after its admin deletes the account', () => {
  it('promotes the oldest registered active member, skipping ghosts and members who left', async () => {
    const groupId = await world.group();
    const admin = await world.member(groupId, { admin: true, joinedAt: day(1) });
    await world.member(groupId, { registered: false, joinedAt: day(2) });
    await world.member(groupId, { joinedAt: day(3), leftAt: day(8) });
    const newer = await world.member(groupId, { joinedAt: day(5) });
    const oldest = await world.member(groupId, { joinedAt: day(4) });

    expect(await world.erase(admin.userId)).toBe('erased');

    expect(await world.admins(groupId)).toEqual([oldest.id]);
    expect(await world.repository.findMemberById(groupId, newer.id)).toMatchObject({
      role: 'member',
    });
  });

  it('breaks a tie on the join date with the smallest member id', async () => {
    const groupId = await world.group();
    const admin = await world.member(groupId, { admin: true });
    const second = 'bbbbbbbb-0000-4000-8000-000000000000';
    const first = 'aaaaaaaa-0000-4000-8000-000000000000';
    await world.member(groupId, { id: second, joinedAt: day(2) });
    await world.member(groupId, { id: first, joinedAt: day(2) });

    await world.erase(admin.userId);

    expect(await world.admins(groupId)).toEqual([first]);
  });

  it('promotes nobody while another admin remains', async () => {
    const groupId = await world.group();
    const admin = await world.member(groupId, { admin: true });
    await world.member(groupId, { joinedAt: day(2) });
    const other = await world.member(groupId, { admin: true, joinedAt: day(3) });

    await world.erase(admin.userId);

    expect(await world.admins(groupId)).toEqual([other.id]);
  });

  it('still erases when only members without an account remain (sad path)', async () => {
    const groupId = await world.group();
    const admin = await world.member(groupId, { admin: true });
    await world.member(groupId, { registered: false });

    expect(await world.erase(admin.userId)).toBe('erased');
    expect(await world.admins(groupId)).toEqual([]);
  });

  it('leaves alone a group without an admin when the deleted user was a plain member', async () => {
    const groupId = await world.group();
    const plain = await world.member(groupId);
    await world.member(groupId, { joinedAt: day(2) });

    await world.erase(plain.userId);

    expect(await world.admins(groupId)).toEqual([]);
  });

  it('promotes in every group the user administered', async () => {
    const first = await world.group();
    const second = await world.group();
    const admin = await world.member(first, { admin: true });
    await world.join(second, admin.userId);
    await connection.pool.query("update group_members set role = 'admin' where user_id = $1", [
      admin.userId,
    ]);
    const inFirst = await world.member(first, { joinedAt: day(2) });
    const inSecond = await world.member(second, { joinedAt: day(2) });

    await world.erase(admin.userId);

    expect(await world.admins(first)).toEqual([inFirst.id]);
    expect(await world.admins(second)).toEqual([inSecond.id]);
  });

  it('undoes the promotion when a later step fails (sad path)', async () => {
    const groupId = await world.group();
    const admin = await world.member(groupId, { admin: true });
    await world.member(groupId, { joinedAt: day(2) });
    const deletion = new DrizzleUserDeletionRepository(
      connection.db,
      [eraseUserGroups, () => Promise.reject(new Error('later step failed'))],
      [lockUserGroups],
    );

    await expect(deletion.erase({ userId: admin.userId, credentialsVersion: 0 })).rejects.toThrow(
      'later step failed',
    );

    expect(await world.admins(groupId)).toEqual([admin.id]);
  });
});

describe('the API entry', () => {
  it('locks the groups of an erased user before their user row', async () => {
    const source = await readFile(new URL('../../src/server.ts', import.meta.url), 'utf8');

    expect(source).toMatch(/beforeUserLocked:\s*\[\s*lockUserGroups\s*,?\s*\]/);
  });
});

describe('joining a group where no member has an account', () => {
  async function ghostsOnly() {
    const groupId = await world.group();
    const admin = await world.member(groupId, { admin: true });
    const ghost = await world.member(groupId, { registered: false });
    const token = await world.invitation(groupId, admin.id);
    const link = await world.claimLink(groupId, ghost.id);
    await world.erase(admin.userId);
    return { groupId, admin, ghost, token, link };
  }

  it('makes whoever joins by invitation the admin, and only the first one', async () => {
    const { groupId, token } = await ghostsOnly();

    const first = await world.accept(token, await world.newUser());
    const second = await world.accept(token, await world.newUser());

    expect([first.role, second.role]).toEqual(['admin', 'member']);
    expect(await world.admins(groupId)).toEqual([first.id]);
  });

  it('makes whoever claims a member the admin', async () => {
    const { groupId, ghost, link } = await ghostsOnly();

    const claimed = await world.claim(link, await world.newUser());

    expect(claimed).toMatchObject({ id: ghost.id, role: 'admin' });
    expect(await world.admins(groupId)).toEqual([ghost.id]);
  });

  it('refuses an expired invitation and names no admin (sad path)', async () => {
    const groupId = await world.group();
    const admin = await world.member(groupId, { admin: true });
    await world.member(groupId, { registered: false });
    const token = await world.invitation(groupId, admin.id, new Date('2026-10-09T00:00:00Z'));
    await world.erase(admin.userId);

    await expect(world.accept(token, await world.newUser())).rejects.toBeInstanceOf(TokenInvalid);
    expect(await world.admins(groupId)).toEqual([]);
  });

  it('refuses a replaced invitation and a replaced or used claim link (sad path)', async () => {
    const groupId = await world.group();
    const admin = await world.member(groupId, { admin: true });
    const ghost = await world.member(groupId, { registered: false });
    const usedGhost = await world.member(groupId, { registered: false });
    const oldToken = await world.invitation(groupId, admin.id);
    await world.invitation(groupId, admin.id);
    const oldLink = await world.claimLink(groupId, ghost.id);
    await world.claimLink(groupId, ghost.id);
    const usedLink = await world.claimLink(groupId, usedGhost.id);
    await connection.pool.query(
      'update group_claim_links set used_at = now() where token_hash=$1',
      [usedLink],
    );
    await world.erase(admin.userId);
    const stranger = await world.newUser();

    await expect(world.accept(oldToken, stranger)).rejects.toBeInstanceOf(TokenInvalid);
    await expect(world.claim(oldLink, stranger)).rejects.toBeInstanceOf(TokenInvalid);
    await expect(world.claim(usedLink, stranger)).rejects.toBeInstanceOf(TokenInvalid);
    expect(await world.admins(groupId)).toEqual([]);
  });

  it('does not make a newcomer admin while some member has an account (sad path)', async () => {
    const groupId = await world.group();
    const plain = await world.member(groupId);
    const ghost = await world.member(groupId, { registered: false });
    const token = await world.invitation(groupId, plain.id);
    const link = await world.claimLink(groupId, ghost.id);

    const joined = await world.accept(token, await world.newUser());
    const claimed = await world.claim(link, await world.newUser());

    expect([joined.role, claimed.role]).toEqual(['member', 'member']);
    expect(await world.admins(groupId)).toEqual([]);
  });
});
