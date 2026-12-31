import { ArrowLeftRight, Layers, UserRound } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { DonutCentre, DonutChart } from '@/components/ui/donut-chart';
import { Panel, PanelLink } from '@/components/ui/panel';
import { FactList } from '@/components/ui/stat-tile';
import { formatMonth } from '@/lib/format-month';
import { useMoneyFormatter } from '@/lib/hidden-amounts';
import { formatRingPercent, ringShares } from '@/lib/ring-shares';
import type { MonthCurrencyView } from '../detail/group-month-view';
import type { OwnBalanceLine } from './own-balance-summary';

/** The month beside the group: what it spent, the caller's part, and on what; one currency at a time. */
export function GroupMonthSpending({
  groupId,
  month,
  currencies,
  balance,
}: {
  groupId: string;
  month: string;
  currencies: readonly MonthCurrencyView[];
  balance: readonly OwnBalanceLine[] | undefined;
}) {
  const t = useTranslations('groups.detail.spending');
  const tOwn = useTranslations('groups.detail.ownBalance');
  const formatMoney = useMoneyFormatter();
  const language = useLocale() === 'en' ? 'en' : 'es';
  const pending = (balance ?? []).filter((line) => line.balance !== 0n);

  return (
    <div className="grid min-w-0 grid-cols-1 gap-5">
      <Panel title={t('title')} description={formatMonth(month, language)}>
        <FactList
          facts={[
            ...currencies.flatMap((entry) => {
              // The currency is only worth saying when there are two.
              const name = (key: 'total' | 'ownShare') =>
                currencies.length > 1 ? t(`${key}In`, { currency: entry.currency }) : t(key);
              return [
                {
                  icon: <Layers />,
                  label: name('total'),
                  value: formatMoney(entry.total, entry.currency, language),
                },
                ...(entry.ownShare === undefined
                  ? []
                  : [
                      {
                        icon: <UserRound />,
                        label: name('ownShare'),
                        value: formatMoney(entry.ownShare, entry.currency, language),
                      },
                    ]),
              ];
            }),
            ...(balance === undefined
              ? []
              : [
                  {
                    icon: <ArrowLeftRight />,
                    label: t('balanceToday'),
                    value:
                      pending.length === 0 ? (
                        tOwn('settled')
                      ) : (
                        <span className="grid">
                          {pending.map((line) => (
                            <span key={line.currency}>
                              {line.balance < 0n ? '−' : '+'}
                              {formatMoney(
                                line.balance < 0n ? -line.balance : line.balance,
                                line.currency,
                                language,
                              )}
                            </span>
                          ))}
                        </span>
                      ),
                  },
                ]),
          ]}
        />
      </Panel>
      {currencies.map((entry) => (
        <Panel
          key={entry.currency}
          title={
            currencies.length > 1
              ? t('byCategoryIn', { currency: entry.currency })
              : t('byCategory')
          }
        >
          <DonutChart
            label={t('byCategory')}
            size="lg"
            segments={ringShares(
              entry.categories.map((line) => ({
                key: line.key,
                label: line.display.label,
                amount: line.total,
              })),
              t('other'),
            ).map((share) => ({ ...share, amount: undefined }))}
            formatPercent={(basisPoints) => formatRingPercent(basisPoints, language)}
            centre={
              <DonutCentre
                label={t('total')}
                value={formatMoney(entry.total, entry.currency, language)}
              />
            }
          />
          <PanelLink href={`/groups/${encodeURIComponent(groupId)}/expenses`}>
            {t('seeExpenses')}
          </PanelLink>
        </Panel>
      ))}
    </div>
  );
}
