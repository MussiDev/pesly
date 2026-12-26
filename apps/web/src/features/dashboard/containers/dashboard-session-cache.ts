import { dashboardResponseSchema, type DashboardResponse } from '@pesly/shared';
import { z } from 'zod';
import { readScreenCopy, writeScreenCopy } from '@/lib/local-store/device-copy';

/** The API's own answer, so a copy is shown in whatever language the person uses then. */
const copySchema = z.object({ dashboard: dashboardResponseSchema });

export interface RememberedDashboard {
  dashboard: DashboardResponse;
  /** ISO instant of the answer. */
  savedAt: string;
}

// The last successful answer of this session. It is also kept in the person's own database on
// the device, so the home screen opens without a connection after a reload; signing out wipes it.
const memory = new Map<string, RememberedDashboard>();

export function rememberDashboard(
  userId: string,
  dashboard: DashboardResponse,
  now: Date = new Date(),
): void {
  memory.set(userId, { dashboard, savedAt: now.toISOString() });
  void writeScreenCopy(userId, 'screen:dashboard', { dashboard });
}

/** Only the same user id gets its own answers back; there is no fallback to another entry. */
export async function recallDashboard(userId: string): Promise<RememberedDashboard | undefined> {
  const remembered = memory.get(userId);
  if (remembered !== undefined) return remembered;
  const copy = await readScreenCopy(userId, 'screen:dashboard', copySchema);
  return copy === null ? undefined : { ...copy.data, savedAt: copy.savedAt };
}

/** An expired session gives its figures up on the device too, not only in memory. */
export async function forgetDashboard(userId: string | undefined): Promise<void> {
  clearDashboardMemory();
  await writeScreenCopy(userId, 'screen:dashboard', null);
}

export function clearDashboardMemory(): void {
  memory.clear();
}
