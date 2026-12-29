import { AppError, type RecurringFrequencyValue, type RecurringMode } from '@pesly/shared';
import type { AccessScope } from '../../shared/access';
import { RecurringLimitReached } from '../domain/errors';
import { MAX_RECURRING_PAYMENTS, type RecurringPayment } from '../domain/recurring-payment';
import { isSamePayment, type RequestedPayment } from '../domain/same-payment';
import { zoneAndToday, type RecurringDependencies } from './dependencies';

export interface CreateRecurringPaymentInput {
  name: string;
  amount: bigint;
  accountId: string;
  categoryId: string;
  frequency: RecurringFrequencyValue;
  weekday?: number | undefined;
  dayOfMonth?: number | undefined;
  month?: number | undefined;
  startDate: string;
  endDate?: string | undefined;
  mode: RecurringMode;
  reminderDays: number;
}

export class CreateRecurringPayment {
  constructor(
    private readonly deps: Pick<RecurringDependencies, 'payments' | 'timeZones' | 'clock'>,
  ) {}

  /**
   * Ownership of the account and the expense category is enforced by the composite foreign keys,
   * so another user's ids fail the insert; archived ones are checked when an occurrence is recorded.
   *
   * With an `id`, the stored payment is looked up first, so a retry never fails for something that
   * changed since (the payment limit); a concurrent attempt that fails reads the winner's.
   */
  async execute(
    scope: AccessScope<'write'>,
    input: CreateRecurringPaymentInput,
    id?: string,
  ): Promise<RecurringPayment & { replayed?: true }> {
    const requested: RequestedPayment = {
      name: input.name,
      amount: input.amount,
      accountId: input.accountId,
      categoryId: input.categoryId,
      frequency: input.frequency,
      weekday: input.frequency === 'weekly' ? (input.weekday ?? null) : null,
      dayOfMonth: input.frequency === 'weekly' ? null : (input.dayOfMonth ?? null),
      month: input.frequency === 'yearly' ? (input.month ?? null) : null,
      startDate: input.startDate,
      endDate: input.endDate ?? null,
      mode: input.mode,
      reminderDays: input.reminderDays,
    };
    if (id === undefined) return this.create(scope, requested);

    const before = await this.deps.payments.find(scope, id);
    if (before !== null) return replay(before, requested);
    try {
      return await this.create(scope, requested, id);
    } catch (error) {
      const stored = await this.deps.payments.find(scope, id);
      if (stored === null) throw error;
      return replay(stored, requested);
    }
  }

  private async create(
    scope: AccessScope<'write'>,
    requested: RequestedPayment,
    id?: string,
  ): Promise<RecurringPayment> {
    if ((await this.deps.payments.count(scope)) >= MAX_RECURRING_PAYMENTS) {
      throw new RecurringLimitReached();
    }
    const { today } = await zoneAndToday(this.deps, scope.userId);
    return this.deps.payments.create(
      scope,
      { ...requested, scheduleFrom: requested.startDate, autoRecordingFrom: today },
      id,
    );
  }
}

function replay(
  stored: RecurringPayment,
  requested: RequestedPayment,
): RecurringPayment & { replayed: true } {
  if (!isSamePayment(stored, requested)) {
    throw new AppError('REQUEST_ID_REUSED', 'This id already recorded another recurring payment');
  }
  return { ...stored, replayed: true };
}
