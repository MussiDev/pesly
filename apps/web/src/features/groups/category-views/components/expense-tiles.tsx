import type { AccountCurrency } from '@pesly/shared';
import { ArrowLeftRight, Layers, UserRound } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { StatTile, StatTiles } from '@/components/ui/stat-tile';
import { useMoneyFormatter } from '@/lib/hidden-amounts';
import type { OwnBalanceLine } from '../../components/own-balance-summary';
import type { SummaryView } from '../types';

/**
 * What the group spent in the month, the caller's part of it, and where the caller stands today.
 * A figure that is not known yet is a dash, and the balance only shows once it is.
 */
export function ExpenseTiles({
  view,
  balances,
}: {
  view: SummaryView | undefined;
  balances: readonly OwnBalanceLine[] | undefined;
}) {
  const t = useTranslations('groups.categoryViews.tiles');
  const tDetail = useTranslations('groups.detail.ownBalance');
  const formatMoney = useMoneyFormatter();
  const language = useLocale() === 'en' ? 'en' : 'es';
  const money = (amount: bigint, currency: AccountCurrency) =>
    formatMoney(amount, currency, language);
  const zero = money(0n, 'ARS');
  const currencies = view?.currencies ?? [];
  const totals = currencies.map((entry) => money(entry.total, entry.currency));
  const shares = currencies.map((entry) =>
    entry.ownShare === undefined ? '—' : money(entry.ownShare, entry.currency),
  );
  const pending = (balances ?? []).filter((line) => line.balance !== 0n);
  const standing = ({ balance, currency }: OwnBalanceLine) => {
    const owes = balance < 0n;
    return tDetail(owes ? 'owes' : 'owed', { amount: money(owes ? -balance : balance, currency) });
  };
  const orZero = (values: string[]) => {
    if (view === undefined) return ['—'];
    return values.length === 0 ? [zero] : values;
  };
  return (
    <StatTiles label={t('label')}>
      <StatTile icon={<Layers />} label={t('total')} values={orZero(totals)} />
      <StatTile icon={<UserRound />} label={t('ownShare')} values={orZero(shares)} />
      {balances === undefined ? null : (
        <StatTile
          highlighted
          className="max-md:col-span-full"
          icon={<ArrowLeftRight />}
          label={t('balance')}
          values={pending.length === 0 ? [tDetail('settled')] : pending.map(standing)}
        />
      )}
    </StatTiles>
  );
}
