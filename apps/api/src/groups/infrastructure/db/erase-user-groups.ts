import { and, asc, eq, inArray, isNotNull, isNull } from 'drizzle-orm';
import type { NodePgQueryResultHKT } from 'drizzle-orm/node-postgres';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import { groupMembers, groups } from './schema';

/**
 * A database handle or a transaction on it, declared structurally so the erasure transaction of
 * identity can be passed in without groups importing identity internals.
 */
export type EraseDatabase = PgDatabase<NodePgQueryResultHKT>;

export const FORMER_MEMBER_NAME = 'Former member';

/**
 * Locks every group the user is an active member of, in id order so two erasures cannot deadlock.
 * It must run before the `users` row is locked: an expense or a settlement holds its group and then
 * needs that row for the user's notice, so the opposite order deadlocks.
 */
export async function lockUserGroups(tx: EraseDatabase, userId: string): Promise<void> {
  await tx
    .select({ id: groups.id })
    .from(groups)
    .where(
      inArray(
        groups.id,
        tx
          .select({ id: groupMembers.groupId })
          .from(groupMembers)
          .where(and(eq(groupMembers.userId, userId), isNull(groupMembers.leftAt))),
      ),
    )
    .orderBy(asc(groups.id))
    .for('update');
}

/**
 * Turns every membership of the user into a ghost named "Former member" with the role `member`,
 * keeping the member row so the group stays intact (spec D10). A group the user administered and
 * that is left without an admin passes to its oldest registered member. The key from members to
 * users restricts, so this must run before the `users` row is deleted. Both are registered by the
 * composition root: `lockUserGroups` before the user is locked, this one as an erasure step.
 */
export async function eraseUserGroups(tx: EraseDatabase, userId: string): Promise<void> {
  // Again, for a group joined since the first call; the roles below are read under these locks.
  await lockUserGroups(tx, userId);
  const administered = await tx
    .select({ groupId: groupMembers.groupId })
    .from(groupMembers)
    .where(
      and(
        eq(groupMembers.userId, userId),
        eq(groupMembers.role, 'admin'),
        isNull(groupMembers.leftAt),
      ),
    );
  // One statement: the checks of the table hold for the whole row at once.
  await tx
    .update(groupMembers)
    .set({ userId: null, displayName: FORMER_MEMBER_NAME, role: 'member' })
    .where(eq(groupMembers.userId, userId));
  for (const { groupId } of administered) await passAdminOn(tx, groupId);
}

async function passAdminOn(tx: EraseDatabase, groupId: string): Promise<void> {
  const active = and(eq(groupMembers.groupId, groupId), isNull(groupMembers.leftAt));
  const [admin] = await tx
    .select({ id: groupMembers.id })
    .from(groupMembers)
    .where(and(active, eq(groupMembers.role, 'admin')))
    .limit(1);
  if (admin) return;
  const [oldest] = await tx
    .select({ id: groupMembers.id })
    .from(groupMembers)
    .where(and(active, isNotNull(groupMembers.userId)))
    .orderBy(asc(groupMembers.joinedAt), asc(groupMembers.id))
    .limit(1);
  if (!oldest) return;
  await tx.update(groupMembers).set({ role: 'admin' }).where(eq(groupMembers.id, oldest.id));
}
