import { dashboardResponseSchema, netWorthResponseSchema } from '@pesly/shared';
import { z } from 'zod';
import { readScreenCopy, writeScreenCopy } from '@/lib/local-store/device-copy';

const answersSchema = z.object({
  dashboard: dashboardResponseSchema,
  /** Null when the series request had failed at the time. */
  series: netWorthResponseSchema.nullable(),
});

/** The API's own answers, so a copy is shown in whatever language the person uses then. */
export type DashboardAnswers = z.infer<typeof answersSchema>;

export interface RememberedDashboard extends DashboardAnswers {
  /** ISO instant of the answers. */
  savedAt: string;
}

// The last successful answers of this session. They are also kept in the person's own database on
// the device, so the home screen opens without a connection after a reload; signing out wipes it.
const memory = new Map<string, RememberedDashboard>();

export function rememberDashboard(
  userId: string,
  answers: DashboardAnswers,
  now: Date = new Date(),
): void {
  memory.set(userId, { ...answers, savedAt: now.toISOString() });
  void writeScreenCopy(userId, 'screen:dashboard', answers);
}

/** Only the same user id gets its own answers back; there is no fallback to another entry. */
export async function recallDashboard(userId: string): Promise<RememberedDashboard | undefined> {
  const remembered = memory.get(userId);
  if (remembered !== undefined) return remembered;
  const copy = await readScreenCopy(userId, 'screen:dashboard', answersSchema);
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
