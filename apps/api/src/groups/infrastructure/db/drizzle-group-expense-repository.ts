import { AUTOMATIC_SEND_CATEGORY_KEY, type AutomaticCategoryChange } from '@pesly/shared';
import { and, desc, eq, gte, inArray, lte, or, sql, type SQL } from 'drizzle-orm';
import { ResourceNotFound } from '../../../shared/access';
import type { Database } from '../../../shared/db/client';
import { violatedConstraint } from '../../../shared/db/pg-errors';
import type {
  GroupExpensePageResult,
  GroupExpenseRepository,
  ListExpensesQuery,
  ListPersonalSharesQuery,
  NewGroupExpense,
  PersonalSharesPageResult,
  SavedExpense,
  UpdateGroupExpenseData,
  DeleteGroupExpenseData,
  LinkPayerMovementData,
} from '../../application/ports/group-expense-repository';
import type { CardInstallments } from '../../application/ports/card-installments';
import type { PayerMovementRecorder } from '../../application/ports/payer-movement-recorder';
import {
  ExpenseAmountNotPositive,
  GroupExpenseAlreadyLinked,
  GroupExpenseAmountFixed,
  GroupExpenseCategoryInvalid,
  GroupInstallmentAlreadySent,
  GroupMovementAlreadySent,
  GroupMovementChanged,
  GroupMovementMismatch,
  GroupMovementNotExpense,
  GroupPayerOnly,
  GroupSplitMemberInvalid,
  type DefaultSplit,
  type GroupExpense,
  type GroupExpenseShare,
  type PersonalShare,
} from '../../domain/group-expense';
import { GroupRecordConflictError } from '../../domain/errors';
import {
  assertChangedMembersActive,
  expenseChangedMembers,
  expenseSnapshot,
} from '../../domain/group-change';
import { ensureDefaultCategory, findEquivalentCategory } from './ensure-default-category';
import { allActiveMembers, lockGroup } from './group-locks';
import { publishGroupNotices, type RenderGroupNoticeText } from './group-notices';
import { decodeCursor, pageOf, type Cursor } from './keyset-cursor';
import {
  groupActivityLog,
  groupDefaultSplitShares,
  groupExpenseShares,
  groupExpenses,
  groupMembers,
  groups,
} from './schema';

/** The transaction handle drizzle passes to the callback of `Database.transaction`. */
type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

const CHECK_VIOLATION = '23514';
const MEMBER_KEYS: readonly (string | undefined)[] = [
  'group_expenses_payer_group_fk',
  'group_expenses_creator_group_fk',
  'group_expense_shares_member_group_fk',
  'group_activity_log_member_group_fk',
  'group_default_split_shares_member_group_fk',
];
const CATEGORY_KEY = 'group_expenses_category_id_group_categories_id_fk';
const AMOUNT_CHECK = 'group_expenses_amount_check';
const MOVEMENT_LINK_UNIQUE = 'group_expenses_payer_movement_unique';

const INSTALLMENT_UNIQUE = 'group_expenses_installment_unique';

const PRIMARY_KEY = 'group_expenses_pkey';

const expenseColumns = {
  id: groupExpenses.id,
  groupId: groupExpenses.groupId,
  payerMemberId: groupExpenses.payerMemberId,
  createdByMemberId: groupExpenses.createdByMemberId,
  amount: groupExpenses.amount,
  currency: groupExpenses.currency,
  occurredAt: groupExpenses.occurredAt,
  categoryId: groupExpenses.categoryId,
  description: groupExpenses.description,
  splitMode: groupExpenses.splitMode,
  payerMovementId: groupExpenses.payerMovementId,
  adoptedMovement: groupExpenses.adoptedMovement,
  installmentPurchaseId: groupExpenses.installmentPurchaseId,
  installmentNumber: groupExpenses.installmentNumber,
  createdAt: groupExpenses.createdAt,
  version: groupExpenses.version,
};

type ExpenseRow = typeof groupExpenses.$inferSelect;

function checkViolation(error: unknown): string | undefined {
  let current: unknown = error;
  for (let depth = 0; depth <= 5 && current instanceof Error; depth += 1) {
    if (Reflect.get(current, 'code') === CHECK_VIOLATION) {
      const constraint: unknown = Reflect.get(current, 'constraint');
      return typeof constraint === 'string' ? constraint : undefined;
    }
    current = current.cause;
  }
  return undefined;
}

/** The violations a caller can cause become typed errors; anything else is rethrown as it is. */
function mapWriteError(error: unknown): unknown {
  const foreignKey = violatedConstraint(error, '23503');
  if (MEMBER_KEYS.includes(foreignKey)) return new GroupSplitMemberInvalid();
  if (foreignKey === CATEGORY_KEY) return new GroupExpenseCategoryInvalid();
  if (checkViolation(error) === AMOUNT_CHECK) return new ExpenseAmountNotPositive();
  // Only an id chosen by the client can be taken; whose it is stays untold.
  if (violatedConstraint(error, '23505') === PRIMARY_KEY) return new ResourceNotFound();
  // A send that lost the race on the link: the unique index backs up the movement row lock.
  if (violatedConstraint(error, '23505') === MOVEMENT_LINK_UNIQUE) {
    return new GroupMovementAlreadySent();
  }
  if (violatedConstraint(error, '23505') === INSTALLMENT_UNIQUE) {
    return new GroupInstallmentAlreadySent();
  }
  return error;
}

/** A payer movement exists only for a registered payer, so a missing user is corrupt data. */
function requirePayerUser(userId: string | null): string {
  if (userId === null) throw new Error('The payer of an expense with a movement has no user');
  return userId;
}

function byMember(a: GroupExpenseShare, b: GroupExpenseShare): number {
  return a.memberId < b.memberId ? -1 : 1;
}

async function loadShares(
  db: Database | Tx,
  expenseIds: readonly string[],
): Promise<Map<string, GroupExpenseShare[]>> {
  const byExpense = new Map<string, GroupExpenseShare[]>();
  if (expenseIds.length === 0) return byExpense;
  const rows = await db
    .select({
      expenseId: groupExpenseShares.expenseId,
      memberId: groupExpenseShares.memberId,
      amount: groupExpenseShares.amount,
      basisPoints: groupExpenseShares.basisPoints,
    })
    .from(groupExpenseShares)
    .where(inArray(groupExpenseShares.expenseId, [...expenseIds]));
  for (const { expenseId, ...share } of rows) {
    const list = byExpense.get(expenseId);
    if (list) list.push(share);
    else byExpense.set(expenseId, [share]);
  }
  for (const list of byExpense.values()) list.sort(byMember);
  return byExpense;
}

function toExpense(row: ExpenseRow, shares: GroupExpenseShare[]): GroupExpense {
  return { ...row, shares };
}

/** Rows strictly after the cursor in `(occurred_at desc, id desc)` order. */
function afterCursor(cursor: Cursor | null): SQL | undefined {
  return cursor === null
    ? undefined
    : sql`(${groupExpenses.occurredAt}, ${groupExpenses.id}) < (${cursor.occurredAt.toISOString()}::timestamptz, ${cursor.id}::uuid)`;
}

export class DrizzleGroupExpenseRepository implements GroupExpenseRepository {
  /** Without `renderNotice` no member is notified; the routes always pass it. */
  constructor(
    private readonly db: Database,
    private readonly recorder: PayerMovementRecorder<Tx>,
    private readonly renderNotice?: RenderGroupNoticeText,
    private readonly installments?: CardInstallments<Tx>,
  ) {}

  async saveExpense(data: NewGroupExpense): Promise<SavedExpense> {
    try {
      return await this.db.transaction(async (tx) => {
        // Group lock first, then the members, like the settlement path (spec D10): an expense
        // never lands beside a settlement that is reading the balances, nor for a member who left.
        await lockGroup(tx, data.groupId, 'share');
        const involved = [
          data.payerMemberId,
          data.createdByMemberId,
          data.activity.memberId,
          ...data.shares.map((share) => share.memberId),
        ];
        if (!(await allActiveMembers(tx, data.groupId, involved))) {
          throw new GroupSplitMemberInvalid();
        }
        const adopted = data.adoptedMovement;
        let categoryId = data.categoryId;
        let autoCategory: AutomaticCategoryChange | null = null;
        // The category of what is being sent; undefined when nothing is.
        let sentCategoryKey: string | null | undefined;
        if (adopted !== null) {
          // The movement row is locked after the group and the members and before any write, so
          // concurrent sends of one movement queue here (spec 05i D2).
          const movement = await this.recorder.lockForAdoption(
            tx,
            adopted.userId,
            adopted.movementId,
          );
          if (movement === null) throw new ResourceNotFound();
          if (
            movement.amount !== adopted.expectedAmount ||
            movement.occurredAt.getTime() !== adopted.expectedOccurredAt.getTime()
          ) {
            throw new GroupMovementChanged();
          }
          if (movement.linked) throw new GroupMovementAlreadySent();
          sentCategoryKey = movement.categoryDefaultKey;
        }
        const sent = data.installment;
        if (sent !== undefined) {
          if (!this.installments) throw new Error('Sending an installment needs its reader');
          const { userId, purchaseId, number } = sent;
          const locked = await this.installments.lock(tx, userId, purchaseId, number);
          if (locked === null) throw new ResourceNotFound();
          if (locked.amount !== sent.expectedAmount) throw new GroupMovementChanged();
          sentCategoryKey = locked.categoryDefaultKey;
        }
        // After every refusal check, so a refused send creates or restores nothing (D18).
        if (categoryId === null && sentCategoryKey !== undefined) {
          categoryId = await findEquivalentCategory(tx, data.groupId, sentCategoryKey);
          if (categoryId === null) {
            const ensured = await ensureDefaultCategory(
              tx,
              data.groupId,
              AUTOMATIC_SEND_CATEGORY_KEY,
            );
            categoryId = ensured.categoryId;
            autoCategory = ensured.change;
          }
        }
        if (categoryId === null) throw new GroupExpenseCategoryInvalid();
        const [row] = await tx
          .insert(groupExpenses)
          .values({
            ...(data.id === undefined ? {} : { id: data.id }),
            groupId: data.groupId,
            payerMemberId: data.payerMemberId,
            createdByMemberId: data.createdByMemberId,
            amount: data.amount,
            currency: data.currency,
            occurredAt: data.occurredAt,
            categoryId,
            description: data.description,
            splitMode: data.splitMode,
            createdAt: data.activity.createdAt,
            payerMovementId: adopted?.movementId ?? null,
            adoptedMovement: adopted !== null,
            installmentPurchaseId: sent?.purchaseId ?? null,
            installmentNumber: sent?.number ?? null,
          })
          .returning(expenseColumns);
        if (!row) throw new Error('Inserting a group expense returned no row');
        if (data.shares.length > 0) {
          await tx.insert(groupExpenseShares).values(
            data.shares.map((share) => ({
              expenseId: row.id,
              groupId: data.groupId,
              memberId: share.memberId,
              amount: share.amount,
              basisPoints: share.basisPoints,
            })),
          );
        }
        await tx.insert(groupActivityLog).values({
          groupId: data.groupId,
          memberId: data.activity.memberId,
          action: data.activity.action,
          subjectId: row.id,
          createdAt: data.activity.createdAt,
          fromMovement: data.activity.fromMovement,
          autoCategory,
        });
        if (this.renderNotice) {
          await publishGroupNotices(tx, this.renderNotice, {
            kind: 'group_expense',
            groupId: data.groupId,
            subjectId: row.id,
            actorMemberId: data.activity.memberId,
            memberIds: [data.payerMemberId, ...data.shares.map((share) => share.memberId)],
            at: data.activity.createdAt,
          });
        }
        let payerMovementId = row.payerMovementId;
        if (data.payerMovement !== null) {
          payerMovementId = (await this.recorder.record(tx, data.payerMovement)).id;
          await tx
            .update(groupExpenses)
            .set({ payerMovementId })
            .where(eq(groupExpenses.id, row.id));
        }
        const shares = data.shares.map((share) => ({ ...share })).sort(byMember);
        return { ...toExpense({ ...row, payerMovementId }, shares), autoCategory };
      });
    } catch (error) {
      throw mapWriteError(error);
    }
  }

  async linkPayerMovement(data: LinkPayerMovementData): Promise<GroupExpense> {
    try {
      return await this.db.transaction(async (tx) => {
        // The order of an expense change: the group, then the movement being adopted, then the
        // expense row, then the payer member. The movement goes before the expense row because the
        // payer deleting it reaches the expense row through `on delete set null`.
        await lockGroup(tx, data.groupId, 'share');
        const link = data.link;
        let adoptedCurrency: string | null = null;
        if (link.mode === 'adopt') {
          const movement = await this.recorder.lockForAdoption(
            tx,
            data.payerUserId,
            link.movementId,
          );
          if (movement === null) throw new ResourceNotFound();
          if (movement.type !== 'expense') throw new GroupMovementNotExpense();
          if (
            movement.amount !== link.expectedAmount ||
            movement.occurredAt.getTime() !== link.expectedOccurredAt.getTime()
          ) {
            throw new GroupMovementChanged();
          }
          if (movement.linked) throw new GroupMovementAlreadySent();
          adoptedCurrency = movement.currency;
        }
        const [row] = await tx
          .select(expenseColumns)
          .from(groupExpenses)
          .where(and(eq(groupExpenses.groupId, data.groupId), eq(groupExpenses.id, data.expenseId)))
          .for('update');
        if (!row) throw new ResourceNotFound();
        // The payer can move the movement to an account of another currency after the use case read it.
        if (adoptedCurrency !== null && adoptedCurrency !== row.currency) {
          throw new GroupMovementMismatch();
        }
        // Two requests for the same expense queue on the row lock: the loser finds it linked.
        if (row.payerMovementId !== null || row.installmentPurchaseId !== null)
          throw new GroupExpenseAlreadyLinked();
        const [payer] = await tx
          .select({ userId: groupMembers.userId, leftAt: groupMembers.leftAt })
          .from(groupMembers)
          .where(
            and(eq(groupMembers.groupId, data.groupId), eq(groupMembers.id, row.payerMemberId)),
          )
          .for('share');
        if (!payer || payer.leftAt !== null || payer.userId !== data.payerUserId) {
          throw new GroupPayerOnly();
        }
        const movementId =
          link.mode === 'adopt'
            ? link.movementId
            : (await this.recorder.record(tx, link.movement)).id;
        // Only the link: no version, no shares and no log row, because nothing shared changes.
        const [updated] = await tx
          .update(groupExpenses)
          .set({ payerMovementId: movementId, adoptedMovement: link.mode === 'adopt' })
          .where(eq(groupExpenses.id, row.id))
          .returning(expenseColumns);
        if (!updated) throw new Error('Linking a group expense returned no row');
        return toExpense(updated, (await loadShares(tx, [row.id])).get(row.id) ?? []);
      });
    } catch (error) {
      throw mapWriteError(error);
    }
  }

  async updateExpense(data: UpdateGroupExpenseData): Promise<GroupExpense> {
    try {
      return await this.db.transaction(async (tx) => {
        const locked = await this.lockExpenseForChange(
          tx,
          data.groupId,
          data.expenseId,
          data.activity.memberId,
          data.shares.map((share) => share.memberId),
          data.baseVersion,
        );
        const { stored, payerUserId } = locked;
        if (stored.installmentPurchaseId && data.amount !== stored.amount) {
          throw new GroupExpenseAmountFixed();
        }
        const newShares = data.shares.map((share) => ({
          memberId: share.memberId,
          amount: share.amount,
        }));
        assertChangedMembersActive(
          expenseChangedMembers(
            { payerMemberId: stored.payerMemberId, amount: stored.amount, shares: stored.shares },
            { payerMemberId: stored.payerMemberId, amount: data.amount, shares: newShares },
          ),
          locked.active,
        );
        const [row] = await tx
          .update(groupExpenses)
          .set({
            amount: data.amount,
            occurredAt: data.occurredAt,
            categoryId: data.categoryId,
            description: data.description,
            splitMode: data.splitMode,
            version: sql`${groupExpenses.version} + 1`,
          })
          .where(eq(groupExpenses.id, stored.id))
          .returning(expenseColumns);
        if (!row) throw new Error('Updating a group expense returned no row');
        await tx.delete(groupExpenseShares).where(eq(groupExpenseShares.expenseId, stored.id));
        if (data.shares.length > 0) {
          await tx.insert(groupExpenseShares).values(
            data.shares.map((share) => ({
              expenseId: stored.id,
              groupId: data.groupId,
              memberId: share.memberId,
              amount: share.amount,
              basisPoints: share.basisPoints,
            })),
          );
        }
        // `before` is what the lock just read, never what the caller read earlier (spec D10).
        await tx.insert(groupActivityLog).values({
          groupId: data.groupId,
          memberId: data.activity.memberId,
          action: data.activity.action,
          subjectId: stored.id,
          createdAt: data.activity.createdAt,
          fromMovement: false,
          autoCategory: null,
          before: expenseSnapshot(stored),
          after: data.activity.after,
        });
        if (stored.payerMovementId !== null) {
          await this.recorder.update(tx, {
            userId: requirePayerUser(payerUserId),
            movementId: stored.payerMovementId,
            amount: data.amount,
            occurredAt: data.occurredAt,
            note: data.description,
            rateType: data.rateType,
            keepNote: stored.adoptedMovement,
          });
        }
        return toExpense(
          row,
          data.shares
            .map((share) => ({
              memberId: share.memberId,
              amount: share.amount,
              basisPoints: share.basisPoints,
            }))
            .sort(byMember),
        );
      });
    } catch (error) {
      throw mapWriteError(error);
    }
  }

  async deleteExpense(data: DeleteGroupExpenseData): Promise<void> {
    try {
      await this.db.transaction(async (tx) => {
        const { stored, payerUserId, active } = await this.lockExpenseForChange(
          tx,
          data.groupId,
          data.expenseId,
          data.activity.memberId,
          [],
          data.baseVersion,
        );
        assertChangedMembersActive(
          expenseChangedMembers(
            { payerMemberId: stored.payerMemberId, amount: stored.amount, shares: stored.shares },
            null,
          ),
          active,
        );
        await tx.delete(groupExpenses).where(eq(groupExpenses.id, stored.id));
        await tx.insert(groupActivityLog).values({
          groupId: data.groupId,
          memberId: data.activity.memberId,
          action: data.activity.action,
          subjectId: stored.id,
          createdAt: data.activity.createdAt,
          fromMovement: false,
          autoCategory: null,
          before: expenseSnapshot(stored),
          after: null,
        });
        // An adopted expense never owned its movement: deleting it detaches (spec 05i D5).
        if (stored.payerMovementId !== null && !stored.adoptedMovement) {
          await this.recorder.remove(tx, {
            userId: requirePayerUser(payerUserId),
            movementId: stored.payerMovementId,
          });
        }
      });
    } catch (error) {
      throw mapWriteError(error);
    }
  }

  /**
   * The locks of spec D4 in the order creation uses: the group `for share`, then the payer's
   * movement `for update` when there is one, then the expense row `for update` (so two edits of
   * one expense queue and the second reads what the first left), then the member rows by id.
   * The movement goes before the expense row because the payer deleting it (or erasing the
   * account) locks the movement first and then reaches the expense row through `on delete set
   * null`; the opposite order here would deadlock. The id is read unlocked first; once the expense
   * row is locked it can only have changed to null (the movement went), which needs no lock.
   * Returns the stored expense, the payer's user and the ids of the members that are still
   * active. The acting member must be one of them, or the answer is 404 like a non-member.
   */
  private async lockExpenseForChange(
    tx: Tx,
    groupId: string,
    expenseId: string,
    actorMemberId: string,
    extraMemberIds: readonly string[],
    baseVersion: number,
  ): Promise<{
    stored: GroupExpense;
    payerUserId: string | null;
    active: ReadonlySet<string>;
  }> {
    await lockGroup(tx, groupId, 'share');
    const [peek] = await tx
      .select({ payerMovementId: groupExpenses.payerMovementId })
      .from(groupExpenses)
      .where(and(eq(groupExpenses.groupId, groupId), eq(groupExpenses.id, expenseId)));
    if (peek?.payerMovementId) {
      await tx.execute(sql`select id from movements where id = ${peek.payerMovementId} for update`);
    }
    const [row] = await tx
      .select(expenseColumns)
      .from(groupExpenses)
      .where(and(eq(groupExpenses.groupId, groupId), eq(groupExpenses.id, expenseId)))
      .for('update');
    if (!row) throw new ResourceNotFound();
    const stored = toExpense(row, (await loadShares(tx, [row.id])).get(row.id) ?? []);
    const wanted = [
      ...new Set([
        stored.payerMemberId,
        ...stored.shares.map((share) => share.memberId),
        actorMemberId,
        ...extraMemberIds,
      ]),
    ];
    const members = await tx
      .select({ id: groupMembers.id, userId: groupMembers.userId, leftAt: groupMembers.leftAt })
      .from(groupMembers)
      .where(and(eq(groupMembers.groupId, groupId), inArray(groupMembers.id, wanted)))
      .orderBy(groupMembers.id)
      .for('share');
    // A member of another group (or a missing one) is not a split member of this group.
    if (members.length !== wanted.length) throw new GroupSplitMemberInvalid();
    if (!members.some((member) => member.id === actorMemberId && member.leftAt === null)) {
      throw new ResourceNotFound();
    }
    // After the record and the acting member are known (a conflict never reveals a record the
    // caller cannot touch) and before any write: an older or newer version is refused (spec 04e D3).
    if (baseVersion !== stored.version) {
      throw new GroupRecordConflictError({ kind: 'expense', current: stored }, baseVersion);
    }
    return {
      stored,
      payerUserId: members.find((member) => member.id === stored.payerMemberId)?.userId ?? null,
      active: new Set(members.filter((member) => member.leftAt === null).map((m) => m.id)),
    };
  }

  async listExpenses(groupId: string, query: ListExpensesQuery): Promise<GroupExpensePageResult> {
    const cursor = query.cursor === undefined ? null : decodeCursor(query.cursor);
    const rows = await this.db
      .select(expenseColumns)
      .from(groupExpenses)
      .where(
        and(
          eq(groupExpenses.groupId, groupId),
          query.categoryIds === undefined
            ? undefined
            : inArray(groupExpenses.categoryId, [...query.categoryIds]),
          query.payerMemberId === undefined
            ? undefined
            : eq(groupExpenses.payerMemberId, query.payerMemberId),
          query.from === undefined ? undefined : gte(groupExpenses.occurredAt, query.from),
          query.to === undefined ? undefined : lte(groupExpenses.occurredAt, query.to),
          afterCursor(cursor),
        ),
      )
      .orderBy(desc(groupExpenses.occurredAt), desc(groupExpenses.id))
      .limit(query.limit + 1);
    const page = pageOf(rows, query.limit);
    const shares = await loadShares(
      this.db,
      page.items.map((row) => row.id),
    );
    return {
      items: page.items.map((row) => toExpense(row, shares.get(row.id) ?? [])),
      nextCursor: page.nextCursor,
    };
  }

  async getExpense(groupId: string, expenseId: string): Promise<GroupExpense | null> {
    const [row] = await this.db
      .select(expenseColumns)
      .from(groupExpenses)
      .where(and(eq(groupExpenses.groupId, groupId), eq(groupExpenses.id, expenseId)))
      .limit(1);
    if (!row) return null;
    const shares = await loadShares(this.db, [row.id]);
    return toExpense(row, shares.get(row.id) ?? []);
  }

  async listPersonalShares(
    userId: string,
    query: ListPersonalSharesQuery,
  ): Promise<PersonalSharesPageResult> {
    const cursor = query.cursor === undefined ? null : decodeCursor(query.cursor);
    // A user can have several member rows in one group (leaving and rejoining); each row only
    // matches the expenses it paid or shared, so an expense still appears once per row involved.
    const rows = await this.db
      .select({
        id: groupExpenses.id,
        groupId: groupExpenses.groupId,
        currency: groupExpenses.currency,
        occurredAt: groupExpenses.occurredAt,
        amount: groupExpenses.amount,
        shareAmount: sql<string>`coalesce(${groupExpenseShares.amount}, 0)::text`,
        isPayer: sql<boolean>`${groupExpenses.payerMemberId} = ${groupMembers.id}`,
      })
      .from(groupMembers)
      .innerJoin(groupExpenses, eq(groupExpenses.groupId, groupMembers.groupId))
      .leftJoin(
        groupExpenseShares,
        and(
          eq(groupExpenseShares.expenseId, groupExpenses.id),
          eq(groupExpenseShares.memberId, groupMembers.id),
        ),
      )
      .where(
        and(
          eq(groupMembers.userId, userId),
          or(
            eq(groupExpenses.payerMemberId, groupMembers.id),
            eq(groupExpenseShares.memberId, groupMembers.id),
          ),
          query.from === undefined ? undefined : gte(groupExpenses.occurredAt, query.from),
          query.to === undefined ? undefined : lte(groupExpenses.occurredAt, query.to),
          afterCursor(cursor),
        ),
      )
      .orderBy(desc(groupExpenses.occurredAt), desc(groupExpenses.id))
      .limit(query.limit + 1);
    const page = pageOf(rows, query.limit);
    const items: PersonalShare[] = page.items.map((row) => {
      const shareAmount = BigInt(row.shareAmount);
      return {
        expenseId: row.id,
        groupId: row.groupId,
        currency: row.currency,
        occurredAt: row.occurredAt,
        shareAmount,
        receivableAmount: row.isPayer ? row.amount - shareAmount : null,
      };
    });
    return { items, nextCursor: page.nextCursor };
  }

  async getDefaultSplit(groupId: string): Promise<DefaultSplit> {
    const [group] = await this.db
      .select({ mode: groups.defaultSplitMode })
      .from(groups)
      .where(eq(groups.id, groupId))
      .limit(1);
    if (!group || group.mode === 'equal') return { mode: 'equal' };
    const shares = await this.db
      .select({
        memberId: groupDefaultSplitShares.memberId,
        basisPoints: groupDefaultSplitShares.basisPoints,
      })
      .from(groupDefaultSplitShares)
      .where(eq(groupDefaultSplitShares.groupId, groupId));
    return { mode: 'percentage', shares };
  }

  async setDefaultSplit(groupId: string, split: DefaultSplit): Promise<DefaultSplit> {
    try {
      await this.db.transaction(async (tx) => {
        // Same lock and recheck as an expense, so a member who leaves cannot be named (spec D10).
        await lockGroup(tx, groupId, 'share');
        const named = split.mode === 'percentage' ? split.shares.map((s) => s.memberId) : [];
        if (!(await allActiveMembers(tx, groupId, named))) throw new GroupSplitMemberInvalid();
        await tx.update(groups).set({ defaultSplitMode: split.mode }).where(eq(groups.id, groupId));
        await tx
          .delete(groupDefaultSplitShares)
          .where(eq(groupDefaultSplitShares.groupId, groupId));
        if (split.mode === 'percentage' && split.shares.length > 0) {
          await tx.insert(groupDefaultSplitShares).values(
            split.shares.map((share) => ({
              groupId,
              memberId: share.memberId,
              basisPoints: share.basisPoints,
            })),
          );
        }
      });
    } catch (error) {
      throw mapWriteError(error);
    }
    return this.getDefaultSplit(groupId);
  }
}
