import type { CategoryResponse, MovementGroupLink } from '@pesly/shared';
import type { ApiClient } from '@/lib/api-client';
import { readQueuedMovements } from '@/lib/local-store/device-copy';
import { readSessionPointer } from '@/lib/local-store/session-pointer';

/** Every expense category, archived ones included, by id; `null` when they cannot be read. */
export async function loadExpenseCategories(
  api: ApiClient,
): Promise<Map<string, CategoryResponse> | null> {
  const [open, archived] = await Promise.all([
    api.listCategories({ kind: 'expense', archived: false, limit: 100 }),
    api.listCategories({ kind: 'expense', archived: true, limit: 100 }),
  ]);
  if (!open.ok || !archived.ok) return null;
  return new Map([...open.data.items, ...archived.data.items].map((item) => [item.id, item]));
}

/** The names of the person's groups: one request, and only when something is linked to a group. */
export async function loadGroupNames(
  api: ApiClient,
  links: readonly (Pick<MovementGroupLink, 'groupId'> | null)[],
): Promise<Map<string, string>> {
  if (links.every((link) => link === null)) return new Map();
  const groups = await api.listGroups();
  // Without the names the rows still say they are in a group.
  return new Map(groups.ok ? groups.data.map((group) => [group.id, group.name]) : []);
}

/** The movements with a change waiting on this device. */
export async function queuedMovementIds(): Promise<Set<string>> {
  const queued = await readQueuedMovements(readSessionPointer()?.userId);
  return new Set(queued.map((item) => item.id));
}
