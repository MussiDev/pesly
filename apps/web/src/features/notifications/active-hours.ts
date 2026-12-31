import { activeHoursSchema, type ActiveHours } from '@pesly/shared';

/** `540` as the `09:00` a time field holds. */
export function minutesToTime(minutes: number): string {
  const rest = minutes % 60;
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad((minutes - rest) / 60)}:${pad(rest)}`;
}

function timeToMinutes(time: string): number | null {
  const match = /^(\d{2}):(\d{2})/.exec(time);
  if (!match) return null;
  return Number.parseInt(match[1] ?? '', 10) * 60 + Number.parseInt(match[2] ?? '', 10);
}

/** Null when a field is empty or the window is shorter than the API accepts. */
export function checkedHours(from: string, to: string): ActiveHours | null {
  const parsed = activeHoursSchema.safeParse({ from: timeToMinutes(from), to: timeToMinutes(to) });
  return parsed.success ? parsed.data : null;
}
