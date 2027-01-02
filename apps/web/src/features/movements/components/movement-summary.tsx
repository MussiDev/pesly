'use client';

import { ArrowLeft, ChevronDown, RotateCw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { GroupMoneyNotes } from '@/components/group-money-notes';
import { Button } from '@/components/ui/button';
import { CategoryPie, type CategoryPieSegment } from '@/components/ui/category-pie';
import { HeroCard } from '@/components/ui/hero-card';
import { PillTabs } from '@/components/ui/pill-tabs';
import { Skeleton } from '@/components/ui/skeleton';
import type { Locale } from '@/i18n/routing';
import type { MovementSummaryView, SummaryMoney } from '../movement-summary-view';
import { useMoneyFormatter, type MoneyFormatter } from '@/lib/hidden-amounts';

/** How many categories the legend lists before "show all". */
const VISIBLE_CATEGORIES = 5;

export type MovementSummaryState =
  { kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; view: MovementSummaryView };

export interface MovementSummaryProps {
  locale: Locale;
  state: MovementSummaryState;
  /** The category the list is filtered by, with its name: its total heads the card. */
  selectedCategory?: { id: string; label: string } | undefined;
  onSelectCategory: (id: string) => void;
  /** Back to every category; offered while one is chosen. */
  onClearCategory?: (() => void) | undefined;
  /** Switches the breakdown (and the list) between expenses and income. */
  onBreakdownChange?: ((kind: 'expense' | 'income') => void) | undefined;
  onRetry: () => void;
  /** The period control, drawn on the navy card. */
  periodBar?: ReactNode;
}

/** A share in basis points as a whole percent; a sliver above zero reads "<1%". */
function percentText(basisPoints: number, locale: Locale): string {
  const formatter = new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'es-AR');
  if (basisPoints > 0 && basisPoints < 50) return `<${formatter.format(1)}%`;
  return `${formatter.format(Math.round(basisPoints / 100))}%`;
}

/** Nothing in a currency is still a figure: zero pesos, never an empty box. */
function figuresOf(
  amounts: readonly SummaryMoney[],
  locale: Locale,
  formatMoney: MoneyFormatter,
): string[] {
  const shown = amounts.length === 0 ? [{ currency: 'ARS', amount: 0n }] : amounts;
  return shown.map((entry) => formatMoney(entry.amount, entry.currency, locale));
}

/**
 * What the filtered movements add up to, on the navy card under the month in view, and where they
 * went on a ring below it; never fetches.
 */
export function MovementSummary({
  locale,
  state,
  selectedCategory,
  onSelectCategory,
  onClearCategory,
  onBreakdownChange,
  onRetry,
  periodBar,
}: MovementSummaryProps) {
  const t = useTranslations('movements.summary');
  const tGroups = useTranslations('groupMoney');
  const formatMoney = useMoneyFormatter();
  const [expanded, setExpanded] = useState(false);
  const figures = state.kind === 'ready' ? heroFigures(state.view) : {};

  function heroFigures(view: MovementSummaryView) {
    const amounts = (values: readonly SummaryMoney[]) => figuresOf(values, locale, formatMoney);
    if (selectedCategory === undefined) {
      return {
        title: t('spent'),
        figures: amounts(view.expense),
        rows: [
          { label: t('earned'), values: amounts(view.income) },
          ...(view.paidForOthers.length === 0
            ? []
            : [{ label: tGroups('paidForOthers'), values: amounts(view.paidForOthers) }]),
        ],
      };
    }
    const count = view.categories.reduce((sum, category) => sum + category.count, 0);
    return {
      title: t('categoryTotal'),
      figures: amounts(view.breakdown === 'income' ? view.income : view.expense),
      rows: [{ label: t('movementCount'), values: [String(count)] }],
    };
  }

  // One card in every state: the period control stays mounted, so it keeps the focus while the
  // figures of the month just chosen load.
  return (
    <div className="grid min-w-0 gap-4">
      {selectedCategory === undefined || state.kind !== 'ready' ? null : (
        <div className="grid min-w-0 gap-2">
          {onClearCategory === undefined ? null : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="-ml-2 justify-self-start"
              onClick={onClearCategory}
            >
              <ArrowLeft aria-hidden />
              {t('allCategories')}
            </Button>
          )}
          <h2 className="text-title break-words">{selectedCategory.label}</h2>
        </div>
      )}
      <HeroCard tone="plain" label={t('title')} header={periodBar} {...figures}>
        {state.kind === 'loading' ? (
          <div role="status" aria-busy="true">
            <span className="sr-only">{t('loading')}</span>
            <FigureSkeletons />
          </div>
        ) : state.kind === 'failed' ? (
          <div className="flex items-center justify-between gap-2">
            <p className="text-small text-hero-muted">{t('failed')}</p>
            <Button type="button" size="sm" variant="outline" onClick={onRetry}>
              <RotateCw aria-hidden />
              {t('retry')}
            </Button>
          </div>
        ) : (
          <div className="grid gap-1 text-caption text-hero-muted">
            <p>{t('howCounted')}</p>
            {selectedCategory === undefined ? (
              <GroupMoneyNotes
                amounts={state.view.groups}
                money={(amount, currency) => formatMoney(amount, currency, locale)}
                className="grid gap-1"
              />
            ) : null}
          </div>
        )}
      </HeroCard>
      {state.kind === 'ready' ? (
        <SummaryBreakdown
          locale={locale}
          view={state.view}
          selectedCategory={selectedCategory}
          expanded={expanded}
          onToggleExpanded={() => {
            setExpanded((value) => !value);
          }}
          onSelectCategory={onSelectCategory}
          onBreakdownChange={onBreakdownChange}
        />
      ) : null}
    </div>
  );
}

function FigureSkeletons() {
  return (
    <div className="grid gap-3">
      <Skeleton className="h-15 w-2/3 bg-hero-foreground/10" />
      <Skeleton className="h-8 bg-hero-foreground/10" />
    </div>
  );
}

/** The navy card with room for its two figures, so the list keeps its place while they load. */
export function MovementSummarySkeleton() {
  return (
    <div className="grid gap-3 rounded-card bg-hero px-5 pt-4.5 pb-5">
      <Skeleton className="h-11 bg-hero-foreground/10" />
      <FigureSkeletons />
    </div>
  );
}

/** Where the money went, on a ring that opens on demand. */
function SummaryBreakdown({
  locale,
  view,
  selectedCategory,
  expanded,
  onToggleExpanded,
  onSelectCategory,
  onBreakdownChange,
}: {
  locale: Locale;
  view: MovementSummaryView;
  selectedCategory: { id: string; label: string } | undefined;
  expanded: boolean;
  onToggleExpanded: () => void;
  onSelectCategory: (id: string) => void;
  onBreakdownChange: ((kind: 'expense' | 'income') => void) | undefined;
}) {
  const formatMoney = useMoneyFormatter();
  const t = useTranslations('movements.summary');
  const spentLabel = view.breakdown === 'income' ? t('earned') : t('spent');
  const segments: CategoryPieSegment[] = view.categories.map((category) => {
    const label = category.label ?? t('uncategorized');
    return {
      key: category.id ?? 'none',
      label,
      amounts: category.amounts.map((entry) =>
        formatMoney(entry.amount, entry.currency as 'ARS' | 'USD', locale),
      ),
      basisPoints: category.basisPoints,
      // Subcategories share their parent's colour; on their own ring they take distinct ones.
      color: selectedCategory === undefined ? category.color : undefined,
      detail: t('count', { count: category.count }),
      actionLabel: t('filterBy', { name: label }),
      // Movements without a category cannot be filtered on, so their row only informs.
      selectable: category.id !== null,
    };
  });

  return (
    <>
      {onBreakdownChange === undefined ? null : (
        <PillTabs
          label={t('breakdownKind')}
          options={[
            { value: 'expense', label: t('expenses') },
            { value: 'income', label: t('incomes') },
          ]}
          value={view.breakdown}
          onChange={onBreakdownChange}
          className="justify-self-center"
        />
      )}

      {view.categories.length === 0 ? (
        <p className="px-1 text-small text-muted-foreground">{t('empty')}</p>
      ) : (
        // Folded until asked for, so the list stays near the top; a chosen category keeps it open.
        <details
          open={selectedCategory !== undefined}
          className="group rounded-card bg-card px-4 py-1 open:pb-4"
        >
          <summary className="-mx-1 flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-lg px-1 outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
            <h2 className="text-caption font-semibold tracking-wide text-muted-foreground uppercase">
              {selectedCategory !== undefined
                ? t('bySubcategory')
                : view.breakdown === 'income'
                  ? t('byCategoryIncome')
                  : t('byCategory')}
            </h2>
            <ChevronDown
              aria-hidden
              className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none"
            />
          </summary>
          <div className="mt-1 grid gap-1">
            <CategoryPie
              label={view.breakdown === 'income' ? t('byCategoryIncome') : t('byCategory')}
              segments={segments}
              formatPercent={(basisPoints) => percentText(basisPoints, locale)}
              selectedKey={selectedCategory?.id}
              onSelect={onSelectCategory}
              visibleRows={expanded ? undefined : VISIBLE_CATEGORIES}
              centre={
                view.leadCurrency === undefined ? undefined : (
                  <>
                    <span className="text-caption text-muted-foreground">{spentLabel}</span>
                    <span className="text-caption font-bold tabular-nums">
                      {formatMoney(view.breakdownTotal, view.leadCurrency, locale)}
                    </span>
                  </>
                )
              }
            />
            {view.categories.length > VISIBLE_CATEGORIES ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-expanded={expanded}
                onClick={onToggleExpanded}
              >
                {expanded ? t('showLess') : t('showAll', { count: view.categories.length })}
              </Button>
            ) : null}
          </div>
        </details>
      )}
    </>
  );
}
