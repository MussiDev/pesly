'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Meter } from '@/components/ui/meter';
import { Panel } from '@/components/ui/panel';
import { FactList } from '@/components/ui/stat-tile';
import type { Locale } from '@/i18n/routing';
import { useMoneyFormatter } from '@/lib/hidden-amounts';
import { limitUse } from '../card-plastic';

/** The limit against what is owed in pesos, installments to come included. */
export function CardLimit({
  creditLimit,
  debt,
}: {
  creditLimit: string | null | undefined;
  debt: bigint;
}) {
  const t = useTranslations('creditCards.limit');
  const locale: Locale = useLocale() === 'en' ? 'en' : 'es';
  const formatMoney = useMoneyFormatter();
  if (!creditLimit) {
    return (
      <Panel title={t('title')}>
        <p className="text-small text-muted-foreground">{t('missing')}</p>
      </Panel>
    );
  }
  const limit = BigInt(creditLimit);
  const { available, percent } = limitUse(limit, debt);
  return (
    <Panel title={t('title')} description={t('description')}>
      <FactList
        facts={[
          { label: t('total'), value: formatMoney(limit, 'ARS', locale) },
          { label: t('used'), value: formatMoney(debt < 0n ? 0n : debt, 'ARS', locale) },
          { label: t('available'), value: formatMoney(available, 'ARS', locale) },
        ]}
      />
      <div className="flex items-center gap-3 text-small">
        <Meter percent={percent} tone={available < 0n ? 'over' : 'normal'} />
        <span className="tabular-nums">{t('percent', { percent })}</span>
      </div>
      {available < 0n ? <p className="text-small text-destructive">{t('over')}</p> : null}
    </Panel>
  );
}
