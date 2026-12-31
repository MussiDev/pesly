import type { ActiveHours, NotificationPreferences, NoticeKind } from '@pesly/shared';

type PreferenceKey = 'recurring' | 'cards' | 'groups';

/** Null: never pushed, whatever the user prefers. */
const PREFERENCE_BY_KIND: Record<NoticeKind, PreferenceKey | null> = {
  reminder: 'recurring',
  recorded: 'recurring',
  not_recorded: 'recurring',
  card_statement_due: 'cards',
  budget_alert: null,
  group_expense: 'groups',
  group_settlement: 'groups',
};

export function isPushWanted(kind: NoticeKind, preferences: NotificationPreferences): boolean {
  const key = PREFERENCE_BY_KIND[kind];
  return key !== null && preferences[key];
}

const MINUTES_IN_DAY = 1440;

function minuteOfDay(now: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en', {
    hour: 'numeric',
    minute: 'numeric',
    hourCycle: 'h23',
    timeZone,
  }).formatToParts(now);
  const part = (type: 'hour' | 'minute') =>
    Number.parseInt(parts.find((candidate) => candidate.type === type)?.value ?? '0', 10);
  return part('hour') * 60 + part('minute');
}

/**
 * When a push that is ready at `now` may go out: null for right away, else the start of the user's
 * next active hours. The end of the window is outside it.
 */
export function heldUntil(
  now: Date,
  timeZone: string,
  activeHours: ActiveHours | null,
): Date | null {
  if (activeHours === null) return null;
  const { from, to } = activeHours;
  const current = minuteOfDay(now, timeZone);
  const length = (to - from + MINUTES_IN_DAY) % MINUTES_IN_DAY;
  const sinceStart = (current - from + MINUTES_IN_DAY) % MINUTES_IN_DAY;
  if (sinceStart < length) return null;
  const startOfMinute = now.getTime() - (now.getTime() % 60_000);
  return new Date(startOfMinute + (MINUTES_IN_DAY - sinceStart) * 60_000);
}
