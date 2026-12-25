import type { AccountCurrency } from '@pesly/shared';
import { useTranslations } from 'next-intl';
import { SuggestedPayments } from '../balances/suggested-payments';
import type { CurrencyBalanceView, PaymentRow } from '../settlements/balance-view';
import { GroupSectionState, type SectionStatus } from './group-section-state';

interface GroupSuggestedPaymentsSectionProps {
  status: SectionStatus;
  views: readonly CurrencyBalanceView[];
  onRetry: () => void;
  onRecord: (currency: AccountCurrency, payment: PaymentRow) => void;
}

/** The payments that would settle each currency, on the group detail; pure, the container loads them. */
export function GroupSuggestedPaymentsSection({
  status,
  views,
  onRetry,
  onRecord,
}: GroupSuggestedPaymentsSectionProps) {
  const t = useTranslations('groups.detail');
  const withPayments = views.filter((view) => view.payments.length > 0);
  // Nothing to pay: the balance above already says so.
  if (status === 'ready' && withPayments.length === 0) return null;

  return (
    <section aria-labelledby="group-suggested-payments" className="grid grid-cols-1 gap-3">
      <h2 id="group-suggested-payments" className="text-heading">
        {t('suggestedTitle')}
      </h2>
      <GroupSectionState status={status} onRetry={onRetry}>
        {withPayments.length === 0 ? null : (
          <div className="divide-y divide-border/70 rounded-card bg-card px-4">
            {withPayments.map((view) => (
              <SuggestedPayments
                key={view.currency}
                currency={view.currency}
                payments={view.payments}
                selfMemberId={view.rows.find((row) => row.isSelf)?.memberId}
                showTitle={false}
                recordLabel={(payment) =>
                  t('recordFor', {
                    payer: payment.fromName ?? t('unnamed'),
                    payee: payment.toName ?? t('unnamed'),
                  })
                }
                onRecord={(payment) => {
                  onRecord(view.currency, payment);
                }}
              />
            ))}
          </div>
        )}
      </GroupSectionState>
    </section>
  );
}
