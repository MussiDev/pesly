import { formatMoney } from '@pesly/shared';
import { CreditCard, DollarSign, Users, WifiOff, type LucideIcon } from 'lucide-react';
import { useFormatter, useLocale, useNow, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { ProgressRing } from '@/components/ui/progress-ring';
import { Link } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { cn } from '@/lib/utils';
import { HelpSection, SecuritySection } from './landing-sections';
import { PublicHeader } from './public-header';

/** Fictitious figures, in whole pesos and dollars, for the product samples. */
const SAMPLE = {
  purchase: 540_000,
  installments: 6,
  current: 3,
  shared: 48_000,
  share: 24_000,
  dollars: 60,
  rate: 1_450,
  converted: 87_000,
  budget: 72,
} as const;

/** Heights of the sample's columns, in percent of the tallest. */
const SAMPLE_COLUMNS = [45, 60, 40, 55, 75, 65, 100] as const;

/** Each language names itself, whatever the page's language is. */
const LANGUAGE_NAMES = { es: 'Español', en: 'English' } as const;

/** Whole pesos or dollars, written by the same helper as every amount in the app. */
function useMoney() {
  const locale = useLocale();
  return (amount: number, currency: 'ARS' | 'USD' = 'ARS') =>
    formatMoney(BigInt(amount) * 100n, currency, locale);
}

/**
 * The public page a visitor without a session finds at the root: what the product does, with
 * samples drawn from the app's own surfaces. No data access and no client code of its own.
 */
export function LandingPage() {
  const t = useTranslations('landing');
  const app = useTranslations('app');
  const locale = useLocale();

  return (
    <div data-slot="landing" className="flex min-h-dvh flex-col scene-fades bg-scene">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:m-2 focus:rounded-lg focus:bg-card focus:p-3"
      >
        {app('skipToContent')}
      </a>
      <PublicHeader onLanding>
        <nav aria-label={t('nav')} className="flex items-center gap-2">
          <Link href="/sign-in" className={buttonVariants({ variant: 'ghost' })}>
            {t('signIn')}
          </Link>
          <Link href="/register" className={cn(buttonVariants(), 'hidden sm:inline-flex')}>
            {t('createAccount')}
          </Link>
        </nav>
      </PublicHeader>

      <main id="content" className="flex flex-col gap-16 pb-16 md:gap-24">
        <section className="mx-auto grid w-full max-w-6xl items-center gap-10 px-4 pt-4 md:px-8 md:min-h-144 lg:grid-cols-[1.15fr_1fr] lg:pt-12">
          <div className="grid justify-items-start gap-5">
            <p className="border-l-4 border-primary pl-3 text-small font-semibold text-muted-foreground">
              {t('hero.eyebrow')}
            </p>
            <h1 className="text-display text-balance sm:text-5xl lg:text-6xl">{t('hero.title')}</h1>
            <p className="max-w-xl text-body text-muted-foreground">{t('hero.lead')}</p>
            <Actions />
            <Highlights />
          </div>
          <Ledger />
        </section>

        <div id="product" className="grid scroll-mt-4 gap-16 md:gap-24">
          <Feature
            icon={CreditCard}
            title={t('installments.title')}
            body={t('installments.body')}
            sample={<InstallmentSample />}
          />
          <Feature
            icon={Users}
            title={t('shared.title')}
            body={t('shared.body')}
            note={t('shared.note')}
            sample={<SharedSample />}
            flipped
          />
          <Feature
            icon={DollarSign}
            title={t('currencies.title')}
            body={t('currencies.body')}
            note={t('currencies.note')}
            sample={<RateSample />}
          />
        </div>

        <SecuritySection />

        <section className="mx-auto flex w-full max-w-6xl gap-4 px-4 md:px-8">
          <WifiOff aria-hidden className="mt-1 size-6 shrink-0 text-primary" />
          <div className="grid gap-1">
            <h2 className="text-heading">{t('offline.title')}</h2>
            <p className="max-w-2xl text-muted-foreground">{t('offline.body')}</p>
          </div>
        </section>

        <HelpSection />

        <section className="mx-auto w-full max-w-6xl px-4 md:px-8">
          <div className="grid justify-items-start gap-5 rounded-card bg-hero px-6 py-10 text-hero-foreground md:px-10">
            <h2 className="text-title sm:text-display">{t('closing')}</h2>
            <Link
              href="/register"
              className={cn(
                buttonVariants({ size: 'lg' }),
                'bg-hero-action text-hero-action-foreground hover:bg-hero-action/90 active:bg-hero-action/80',
              )}
            >
              {t('createAccount')}
            </Link>
          </div>
        </section>
      </main>

      <footer className="mt-auto border-t">
        <nav
          aria-label={t('language')}
          className="mx-auto flex w-full max-w-6xl gap-2 px-4 py-4 md:px-8"
        >
          {routing.locales.map((option) => (
            <a
              key={option}
              href={`/${option}`}
              hrefLang={option}
              lang={option}
              aria-current={option === locale ? 'page' : undefined}
              className={cn(
                buttonVariants({ variant: 'ghost' }),
                option === locale && 'underline underline-offset-4',
              )}
            >
              {LANGUAGE_NAMES[option]}
            </a>
          ))}
        </nav>
      </footer>
    </div>
  );
}

function Actions() {
  const t = useTranslations('landing');
  return (
    <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
      <Link href="/register" className={buttonVariants({ size: 'lg' })}>
        {t('createAccount')}
      </Link>
      <Link href="/sign-in" className={buttonVariants({ variant: 'outline', size: 'lg' })}>
        {t('signIn')}
      </Link>
    </div>
  );
}

const HIGHLIGHTS = [
  { key: 'expenses', icon: CreditCard },
  { key: 'shared', icon: Users },
  { key: 'currencies', icon: DollarSign },
] as const;

function Highlights() {
  const t = useTranslations('landing.highlights');
  return (
    <ul aria-label={t('label')} className="mt-4 flex w-full flex-wrap gap-x-8 gap-y-3">
      {HIGHLIGHTS.map(({ key, icon: Icon }) => (
        <li key={key} className="flex items-center gap-2 text-small">
          <Icon aria-hidden className="size-5 text-primary" />
          {t(key)}
        </li>
      ))}
    </ul>
  );
}

function SampleBadge({ className }: { className?: string }) {
  const t = useTranslations('landing.sample');
  return (
    <span className={cn('text-caption font-semibold tracking-wide uppercase', className)}>
      {t('badge')}
    </span>
  );
}

/** The signature of the page: the three kinds of entry, one under the other in the same record. */
function Ledger() {
  const t = useTranslations('landing.sample');
  const format = useFormatter();
  const money = useMoney();
  const rows = [
    {
      icon: CreditCard,
      tone: 'text-chart-1',
      name: t('purchase'),
      // As in the movements list: one row on the purchase date, with the whole amount.
      detail: t('purchaseDetail', { total: SAMPLE.installments }),
      amount: money(SAMPLE.purchase),
    },
    {
      icon: Users,
      tone: 'text-chart-5',
      name: t('shared'),
      detail: t('sharedDetail', { amount: money(SAMPLE.shared) }),
      amount: money(SAMPLE.share),
    },
    {
      icon: DollarSign,
      tone: 'text-chart-4',
      name: t('foreign'),
      detail: t('foreignDetail', { rate: money(SAMPLE.rate) }),
      amount: money(SAMPLE.dollars, 'USD'),
    },
  ];

  return (
    <figure className="overflow-hidden rounded-card border-8 border-card/70 bg-card shadow-md lg:-rotate-3">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-2 bg-hero px-5 py-5 text-hero-foreground">
        <span className="font-display text-title">{t('title')}</span>
        <SampleBadge className="text-hero-muted" />
      </figcaption>
      <div className="grid grid-cols-[1.6fr_1fr] gap-3 p-3">
        <div className="grid content-between gap-3 rounded-lg bg-surface p-3">
          <p className="text-small">{t('spending')}</p>
          <div aria-hidden className="flex h-20 items-end gap-2">
            {SAMPLE_COLUMNS.map((height, index) => (
              <span
                key={index}
                className="flex-1 rounded-t-md bg-chart-1"
                style={{ height: `${String(height)}%` }}
              />
            ))}
          </div>
        </div>
        <div className="grid content-between justify-items-center gap-3 rounded-lg bg-surface p-3">
          <p className="justify-self-start text-small">{t('budget')}</p>
          <div className="w-20">
            <ProgressRing percent={SAMPLE.budget}>
              <span className="text-small">
                {format.number(SAMPLE.budget / 100, { style: 'percent' })}
              </span>
            </ProgressRing>
          </div>
        </div>
      </div>
      <ul className="divide-y border-t">
        {rows.map((row) => (
          <li key={row.name} className="flex items-center gap-3 px-5 py-4">
            <row.icon aria-hidden className={cn('size-5 shrink-0', row.tone)} />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{row.name}</p>
              <p className="text-small text-muted-foreground">{row.detail}</p>
            </div>
            <p className="font-display text-heading whitespace-nowrap tabular-nums">{row.amount}</p>
          </li>
        ))}
      </ul>
    </figure>
  );
}

function Feature({
  icon: Icon,
  title,
  body,
  note,
  sample,
  flipped = false,
}: {
  icon: LucideIcon;
  title: string;
  body: string;
  note?: string;
  sample: ReactNode;
  flipped?: boolean;
}) {
  return (
    <section className="mx-auto grid w-full max-w-6xl items-center gap-6 px-4 md:grid-cols-2 md:gap-12 md:px-8">
      <div className={cn('grid gap-3', flipped && 'md:order-2')}>
        <Icon aria-hidden className="size-7 text-primary" />
        <h2 className="text-title text-balance sm:text-display">{title}</h2>
        <p className="text-muted-foreground">{body}</p>
        {note === undefined ? null : <p className="text-small font-semibold">{note}</p>}
      </div>
      {sample}
    </section>
  );
}

function SampleCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <figure className="grid min-w-0 gap-4 rounded-card bg-card p-5">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-display text-heading">{title}</span>
        <SampleBadge className="text-muted-foreground" />
      </figcaption>
      {children}
    </figure>
  );
}

function InstallmentSample() {
  const t = useTranslations('landing.installments');
  const format = useFormatter();
  const money = useMoney();
  const now = useNow();
  // The months the sample spans: the current one is the installment marked as this month.
  const months = Array.from(
    { length: SAMPLE.installments },
    (_, index) =>
      new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + index + 1 - SAMPLE.current, 1)),
  );
  return (
    <SampleCard title={t('sampleTitle', { total: SAMPLE.installments })}>
      <ol className="grid grid-cols-3 gap-2">
        {months.map((date, index) => {
          const number = index + 1;
          const state =
            number < SAMPLE.current ? 'paid' : number === SAMPLE.current ? 'current' : 'pending';
          return (
            <li
              key={date.getTime()}
              className={cn(
                'grid min-w-0 gap-1 rounded-lg p-3',
                state === 'current' ? 'bg-hero text-hero-foreground' : 'bg-surface',
              )}
            >
              <span className="text-caption font-semibold uppercase">
                {format.dateTime(date, { month: 'short', timeZone: 'UTC' })}
              </span>
              <span className="text-small font-semibold tabular-nums">
                {money(SAMPLE.purchase / SAMPLE.installments)}
              </span>
              <span
                className={cn(
                  'text-caption',
                  state === 'current' ? 'text-hero-muted' : 'text-muted-foreground',
                )}
              >
                {t(state)}
              </span>
            </li>
          );
        })}
      </ol>
    </SampleCard>
  );
}

function SharedSample() {
  const t = useTranslations('landing.shared');
  const money = useMoney();
  return (
    <SampleCard title={t('sampleTitle', { amount: money(SAMPLE.shared) })}>
      <div aria-hidden className="grid grid-cols-2 gap-1">
        <span className="h-4 rounded-pill bg-chart-1" />
        <span className="h-4 rounded-pill bg-chart-3" />
      </div>
      <dl className="grid grid-cols-2 gap-1">
        {[t('you'), t('other')].map((label) => (
          <div key={label}>
            <dt className="text-small text-muted-foreground">{label}</dt>
            <dd className="font-display text-title tabular-nums">{money(SAMPLE.share)}</dd>
          </div>
        ))}
      </dl>
      <p className="border-t pt-3 font-semibold text-income">
        {t('owed', { amount: money(SAMPLE.share) })}
      </p>
    </SampleCard>
  );
}

function RateSample() {
  const t = useTranslations('landing.currencies');
  const ledger = useTranslations('landing.sample');
  const money = useMoney();
  return (
    <SampleCard title={ledger('foreign')}>
      <dl className="grid gap-3">
        <div>
          <dt className="text-small text-muted-foreground">{t('then')}</dt>
          <dd className="font-display text-title tabular-nums">
            {t('amount', {
              amount: money(SAMPLE.dollars, 'USD'),
              rate: money(SAMPLE.rate),
            })}
          </dd>
        </div>
        <div className="border-t border-dashed pt-3">
          <dt className="text-small text-muted-foreground">{t('saved')}</dt>
          <dd className="font-display text-display tabular-nums">{money(SAMPLE.converted)}</dd>
        </div>
      </dl>
    </SampleCard>
  );
}
