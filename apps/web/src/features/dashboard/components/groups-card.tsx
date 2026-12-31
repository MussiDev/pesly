'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import type { Currency, GroupsView } from '../dashboard-view';
import { useMoneyFormatter } from '@/lib/hidden-amounts';

const CURRENCIES: Currency[] = ['ARS', 'USD'];

interface GroupsCardProps {
  locale: Locale;
  groups: GroupsView;
  /** The groups themselves, read apart from the totals. */
  names?: ReactNode;
}

/** What is owed either way, per currency, never summed or netted; a zero says nothing, so it is left out. */
export function GroupsCard({ locale, groups, names }: GroupsCardProps) {
  const formatMoney = useMoneyFormatter();
  const t = useTranslations('dashboard.groups');
  const sections = [
    { label: t('owedToYou'), amounts: groups.owedToYou },
    { label: t('youOwe'), amounts: groups.youOwe },
  ]
    .map(({ label, amounts }) => ({
      label,
      amounts,
      currencies: CURRENCIES.filter((currency) => amounts[currency] !== 0n),
    }))
    .filter((section) => section.currencies.length > 0);
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle as="h2">{t('title')}</CardTitle>
      </CardHeader>
      <CardContent className="grid min-w-0 gap-4">
        <div className="flex min-w-0 flex-wrap gap-x-10 gap-y-3">
          {sections.map((section) => (
            <div key={section.label} role="group" aria-label={section.label} className="grid gap-1">
              <span className="text-small text-muted-foreground">{section.label}</span>
              <ul className="grid min-w-0 gap-1">
                {section.currencies.map((currency) => (
                  <li key={currency} className="min-w-0 break-words text-body">
                    {formatMoney(section.amounts[currency], currency, locale)}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        {names}
        <Link
          href="/groups"
          className="inline-flex min-h-11 items-center justify-self-start text-small font-medium text-primary underline-offset-4 hover:underline"
        >
          {t('open')}
        </Link>
      </CardContent>
    </Card>
  );
}
