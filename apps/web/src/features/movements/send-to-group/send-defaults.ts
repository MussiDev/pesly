import { switchSplitMode, type SplitState } from '@/features/groups/split/split-state';
import { initialSplitState } from '@/features/groups/expenses/form/expense-request';

/** The category choice that omits `categoryId`; the server picks the equivalent group category, else "Other expenses" (spec D18). */
export const AUTOMATIC_CATEGORY = 'automatic';

/**
 * The group to preselect: the only one the person has, else the one they last sent to while they
 * are still in it, otherwise none.
 */
export function pickStartingGroup(
  groups: readonly { id: string }[],
  lastUsed: string | undefined,
): string | undefined {
  const [only] = groups;
  if (groups.length === 1) return only?.id;
  return groups.find((group) => group.id === lastUsed)?.id;
}

/**
 * Equal among every active member, whatever the group's own default split is (spec D15); the
 * editor still offers percentage and exact.
 */
export function defaultSendSplit(options: {
  selfMemberId: string;
  members: readonly { id: string }[];
}): SplitState {
  return initialSplitState(
    { mode: 'equal' },
    options.members.map((member) => member.id),
    options.selfMemberId,
  );
}

/** The direct choices: equal parts for everyone, or the id of the one member who owes it all. */
export const EQUAL_FOR_ALL = 'equal';

/**
 * The split of a direct choice. Both are the equal split the groups already have: among everyone,
 * or among one member who is not the payer, whose own share is then nothing.
 */
export function applySplitChoice(
  split: SplitState,
  choice: string,
  memberIds: readonly string[],
): SplitState {
  return {
    ...switchSplitMode(split, 'equal'),
    selectedMemberIds: choice === EQUAL_FOR_ALL ? [...memberIds] : [choice],
  };
}

/** The direct choice a split is, or `undefined` for one made by hand in the editor. */
export function splitChoiceOf(split: SplitState, memberIds: readonly string[]): string | undefined {
  if (split.mode !== 'equal') return undefined;
  const { selectedMemberIds: chosen } = split;
  if (chosen.length === memberIds.length) return EQUAL_FOR_ALL;
  return chosen.length === 1 && chosen[0] !== split.payerMemberId ? chosen[0] : undefined;
}
