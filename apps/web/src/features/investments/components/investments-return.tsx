import type { InvestmentsReturnResponse } from '@pesly/shared';
import { useFormatter, useTranslations } from 'next-intl';
import { Panel } from '@/components/ui/panel';
import { FactList } from '@/components/ui/stat-tile';
import type { Locale } from '@/i18n/routing';
import { formatPercentage } from '@/lib/format-amount';
import { useMoneyFormatter } from '@/lib/hidden-amounts';

const signed = (value: bigint, text: string) => (value > 0n ? `+${text}` : text);

/**
 * What prices did to the investments in the last 30 days, a block per currency: pesos and dollars
 * are never converted nor added. Without enough stored prices it says so, never a figure.
 */
export function InvestmentsReturn({
  response: { period, windowDays, currencies },
  language,
}: {
  response: InvestmentsReturnResponse;
  language: Locale;
}) {
  const t = useTranslations('investments.return');
  const format = useFormatter();
  const money = useMoneyFormatter();
  if (currencies.length === 0) return null;
  const day = (date: string) =>
    format.dateTime(new Date(`${date}T00:00:00Z`), { dateStyle: 'medium', timeZone: 'UTC' });
  const anyFigure = currencies.some(({ status }) => status === 'available');
  return (
    <Panel
      title={t('title', { days: windowDays })}
      {...(period !== null && anyFigure
        ? { description: t('period', { from: day(period.from), to: day(period.to) }) }
        : {})}
    >
      <div className="grid gap-5 sm:grid-cols-2">
        {currencies.map((item) => {
          const { currency } = item;
          if (item.status !== 'available') {
            return (
              <div key={currency} className="grid content-start gap-1">
                <h3 className="text-small text-muted-foreground">{t(`currency.${currency}`)}</h3>
                <p className="text-body">{t('notEnough')}</p>
                <p className="text-small text-muted-foreground">
                  {t(`reasons.${item.status}`, { days: windowDays, recorded: item.recordedDays })}
                </p>
              </div>
            );
          }
          const change = BigInt(item.priceChange);
          const percent = BigInt(item.basisPoints);
          return (
            <div key={currency} className="grid content-start gap-1">
              <h3 className="text-small text-muted-foreground">{t(`currency.${currency}`)}</h3>
              <p className="text-title tabular-nums">
                {signed(percent, formatPercentage(percent, language))}
              </p>
              <FactList
                facts={[
                  {
                    label: t('priceChange'),
                    value: signed(change, money(change, currency, language)),
                  },
                  {
                    label: t('contributions'),
                    value: money(BigInt(item.contributions), currency, language),
                  },
                  {
                    label: t('withdrawals'),
                    value: money(BigInt(item.withdrawals), currency, language),
                  },
                ]}
              />
            </div>
          );
        })}
      </div>
      <p className="text-caption text-muted-foreground">{t('explanation')}</p>
    </Panel>
  );
}
