import { z } from 'zod';

const MINUTES_IN_DAY = 1440;
/** Shorter than this, a push could wait for a window that is over before the next delivery pass. */
export const ACTIVE_HOURS_MIN_MINUTES = 60;

const minuteOfDaySchema = z
  .number()
  .int()
  .min(0)
  .max(MINUTES_IN_DAY - 1);

/** Minutes of the user's day; `to` before `from` means the window goes past midnight. */
export const activeHoursSchema = z
  .object({ from: minuteOfDaySchema, to: minuteOfDaySchema })
  .refine(
    ({ from, to }) => (to - from + MINUTES_IN_DAY) % MINUTES_IN_DAY >= ACTIVE_HOURS_MIN_MINUTES,
    { path: ['to'], message: 'must leave at least one hour' },
  );

export type ActiveHours = z.infer<typeof activeHoursSchema>;

/**
 * What is pushed to the user's devices, and when; read with `GET /push/preferences` and replaced
 * whole with `PUT`. The notices inside the app are kept whatever is chosen here.
 */
export const notificationPreferencesSchema = z.object({
  recurring: z.boolean(),
  cards: z.boolean(),
  groups: z.boolean(),
  /** Null: at any hour. */
  activeHours: activeHoursSchema.nullable(),
});

export type NotificationPreferences = z.infer<typeof notificationPreferencesSchema>;

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  recurring: true,
  cards: true,
  groups: true,
  activeHours: null,
};
