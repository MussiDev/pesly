import { useTranslations } from 'next-intl';
import type { CurrencyBalanceView, PaymentRow } from '../settlements/balance-view';
import { MemberBalanceItem } from './member-balance-row';
import { SuggestedPayments } from './suggested-payments';

interface BalancesByCurrencyProps {
  view: CurrencyBalanceView;
  onRecord: (payment: PaymentRow) => void;
}

/** One currency: every member's balance, then what would settle it or the settled state. */
export function BalancesByCurrency({ view, onRecord }: BalancesByCurrencyProps) {
  const t = useTranslations('groups.balances');
  const label = t('sectionLabel', { currency: view.currency });

  return (
    <section aria-label={label} className="grid grid-cols-1 gap-1 rounded-card bg-card p-4">
      <h2 className="text-heading">{label}</h2>
      {view.settled ? (
        <p className="text-small text-muted-foreground">{t('settled')}</p>
      ) : (
        <>
          <ul className="divide-y divide-border/70">
            {view.rows.map((row) => (
              <MemberBalanceItem key={row.memberId} row={row} currency={view.currency} />
            ))}
          </ul>
          <div className="pt-3">
            <SuggestedPayments
              currency={view.currency}
              payments={view.payments}
              selfMemberId={view.rows.find((row) => row.isSelf)?.memberId}
              onRecord={onRecord}
            />
          </div>
        </>
      )}
    </section>
  );
}
