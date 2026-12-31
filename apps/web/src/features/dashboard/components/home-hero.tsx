'use client';

import { figureStyle } from '@/lib/figure-em';
import { convertMinorUnits } from '@pesly/shared';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  ChevronRight,
  CircleDollarSign,
  TrendingUp,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { HideAmountsButton } from '@/components/hide-amounts-button';
import { SoftDecimals } from '@/components/ui/amount';
import { HeroTabs } from '@/components/ui/hero-tabs';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { formatMoney as formatPlainMoney } from '@/lib/format-amount';
import { useMoneyFormatter } from '@/lib/hidden-amounts';
import { cn } from '@/lib/utils';
import type { Currency, DashboardView } from '../dashboard-view';

type HeroTabKey = 'total' | 'ars' | 'usd' | 'investments';

const TABS: readonly HeroTabKey[] = ['total', 'ars', 'usd', 'investments'];

const DETAIL = {
  total: { href: '/reports/net-worth', label: 'detail.total' },
  ars: { href: '/money', label: 'detail.money' },
  usd: { href: '/money', label: 'detail.money' },
  investments: { href: '/investments', label: 'detail.investments' },
} as const;

const EXPENSE = { type: 'expense', icon: ArrowUpRight } as const;
const INCOME = { type: 'income', icon: ArrowDownLeft } as const;
const TRANSFER = { type: 'transfer', icon: ArrowLeftRight } as const;
const EXCHANGE = { type: 'exchange', icon: CircleDollarSign } as const;

/** The scale of a rate (10,000) over the cents of an amount (100). */
const RATE_TO_MINOR_UNITS = 100n;

interface HomeHeroProps {
  locale: Locale;
  view: Pick<DashboardView, 'currency' | 'available' | 'dueSoon' | 'investments' | 'rate'>;
}

interface Figure {
  value: bigint | null;
  currency: Currency;
}

interface SecondLine extends Figure {
  label: string;
}

const minus = (a: bigint | null, b: bigint | null) => (a === null || b === null ? null : a - b);
const plus = (a: bigint | null, b: bigint | null) => (a === null || b === null ? null : a + b);

/**
 * The home's balance: one figure at a time (everything, pesos, dollars or what is invested), what it
 * leaves after this week's payments under it, and the ways to record a movement.
 */
export function HomeHero({ locale, view }: HomeHeroProps) {
  const t = useTranslations('dashboard.hero');
  const formatMoney = useMoneyFormatter();
  const [tab, setTab] = useState<HeroTabKey>('total');
  const { currency, available, dueSoon, investments, rate } = view;

  const figure: Figure = {
    total: { value: available.total, currency },
    ars: { value: available.ars, currency: 'ARS' as const },
    usd: { value: available.usd, currency: 'USD' as const },
    investments: { value: investments.total, currency },
  }[tab];

  const left = (value: bigint | null, of: Currency): SecondLine =>
    value !== null && value < 0n
      ? { label: t('short'), value: -value, currency: of }
      : { label: t('left'), value, currency: of };

  const second: SecondLine = {
    total: left(minus(available.total, dueSoon.total), currency),
    ars: left(available.ars - dueSoon.ars, 'ARS'),
    usd: {
      label: t('inPesos'),
      value: rate === null ? null : convertMinorUnits(available.usd, 'USD', rate.value),
      currency: 'ARS' as const,
    },
    investments: {
      label: t('withAvailable'),
      value: plus(investments.total, available.total),
      currency,
    },
  }[tab];

  const actions = tab === 'usd' ? [EXPENSE, INCOME, EXCHANGE] : [EXPENSE, INCOME, TRANSFER];

  return (
    <section aria-label={t('tabs.label')} className="min-w-0">
      <HeroTabs
        label={t('tabs.label')}
        tabs={TABS.map((value) => ({ value, label: t(`tabs.${value}`) }))}
        value={tab}
        onChange={setTab}
      >
        <div className="grid min-w-0 gap-3 xl:grid-cols-2 xl:items-end xl:gap-x-8">
          <div className="grid min-w-0">
            <div className="flex min-h-11 min-w-0 flex-wrap items-center justify-between gap-x-3">
              <span className="flex min-w-0 items-center gap-0.5 text-small text-hero-muted">
                <h2 className="min-w-0">{t(`label.${tab}`)}</h2>
                <HideAmountsButton className="text-hero-foreground" />
              </span>
              {rate === null || tab === 'ars' ? null : (
                <Link
                  href="/settings/profile"
                  aria-label={t('rate', {
                    type: t(`rateTypes.${rate.type}`),
                    value: formatPlainMoney(rate.value / RATE_TO_MINOR_UNITS, 'ARS', locale),
                  })}
                  className="inline-flex min-h-11 items-center text-caption text-hero-muted underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {t(`rateTypes.${rate.type}`)}{' '}
                  {formatPlainMoney(rate.value / RATE_TO_MINOR_UNITS, 'ARS', locale)}
                </Link>
              )}
            </div>
            <Link
              href={DETAIL[tab].href}
              className="flex min-h-11 min-w-0 items-center justify-between gap-3 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {figure.value === null ? (
                <span className="min-w-0 text-small">{t('conversionUnavailable')}</span>
              ) : (
                <span className="@container min-w-0 flex-1 text-display">
                  <span
                    data-slot="hero-figure"
                    className="fit-figure tabular-nums"
                    style={figureStyle(formatMoney(figure.value, figure.currency, locale))}
                  >
                    <SoftDecimals text={formatMoney(figure.value, figure.currency, locale)} />
                  </span>
                </span>
              )}
              <span className="sr-only">{t(DETAIL[tab].label)}</span>
              <ChevronRight aria-hidden className="size-6 shrink-0 text-hero-muted" />
            </Link>
          </div>
          {second.value === null ? null : (
            <p
              data-slot="hero-second"
              className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 border-t border-hero-foreground/15 pt-3 text-small xl:min-h-14 xl:border-t-0 xl:border-l xl:pt-0 xl:pl-8"
            >
              <span className="min-w-0 flex-1 basis-40 text-hero-muted">{second.label}</span>
              <span className="font-semibold wrap-anywhere tabular-nums">
                {formatMoney(second.value, second.currency, locale)}
              </span>
            </p>
          )}
          {tab === 'investments' && investments.holdingsWithoutPrice > 0 ? (
            <p role="note" className="text-caption text-hero-muted xl:col-span-full">
              {t('holdingsWithoutPrice', { count: investments.holdingsWithoutPrice })}
            </p>
          ) : null}
          <ul aria-label={t('actions.label')} className="flex min-w-0 gap-2 pt-1 xl:col-span-full">
            {tab === 'investments' ? (
              <HeroAction highlighted href="/investments" icon={<TrendingUp />}>
                {t('actions.investments')}
              </HeroAction>
            ) : (
              actions.map(({ type, icon: Icon }) => (
                <HeroAction
                  key={type}
                  highlighted={type === 'expense'}
                  href={{ pathname: '/movements/new', query: { type } }}
                  icon={<Icon />}
                >
                  {t(`actions.${type}`)}
                </HeroAction>
              ))
            )}
          </ul>
        </div>
      </HeroTabs>
    </section>
  );
}

/** An action on the hero card. The main one is wider and dark, so it reads first. */
function HeroAction({
  highlighted,
  href,
  icon,
  children,
}: {
  highlighted: boolean;
  href: Parameters<typeof Link>[0]['href'];
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <li className={cn('flex min-w-0', highlighted ? 'flex-[1.35]' : 'flex-1')}>
      <Link
        href={href}
        className={cn(
          'flex min-h-14 w-full min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-caption font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring desk:min-h-12 desk:flex-row desk:gap-2 desk:text-small [&_svg]:size-5',
          highlighted
            ? 'bg-primary text-primary-foreground'
            : 'bg-hero-action text-hero-action-foreground',
        )}
      >
        <span aria-hidden="true">{icon}</span>
        {children}
      </Link>
    </li>
  );
}
