import type { RecurringPayment } from './recurring-payment';

/** The fields the person chooses; status and the schedule dates the system moves are left out. */
export type RequestedPayment = Omit<
  RecurringPayment,
  'id' | 'status' | 'createdAt' | 'scheduleFrom' | 'autoRecordingFrom'
>;

/** Whether a repeated creation request names the values the stored payment holds. */
export function isSamePayment(stored: RecurringPayment, data: RequestedPayment): boolean {
  return (
    stored.name === data.name &&
    stored.amount === data.amount &&
    stored.accountId === data.accountId &&
    stored.categoryId === data.categoryId &&
    stored.frequency === data.frequency &&
    stored.weekday === data.weekday &&
    stored.dayOfMonth === data.dayOfMonth &&
    stored.month === data.month &&
    stored.startDate === data.startDate &&
    stored.endDate === data.endDate &&
    stored.mode === data.mode &&
    stored.reminderDays === data.reminderDays
  );
}
