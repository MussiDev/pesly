import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

type Catalog = { [key: string]: string | Catalog };

function load(locale: string): Catalog {
  const path = fileURLToPath(new URL(`../messages/${locale}.json`, import.meta.url));
  return JSON.parse(readFileSync(path, 'utf8')) as Catalog;
}

function flatten(catalog: Catalog, prefix = ''): Record<string, string> {
  return Object.entries(catalog).reduce<Record<string, string>>((all, [key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return typeof value === 'string'
      ? { ...all, [path]: value }
      : { ...all, ...flatten(value, path) };
  }, {});
}

const REQUIRED = [
  'dashboard.title',
  'dashboard.month.leftOut',
  'dashboard.month.leftOutReason',
  'dashboard.month.pendingCard.label',
  'dashboard.month.pendingCard.due',
  'dashboard.month.pendingCard.leftOut',
  'dashboard.month.pendingCard.reason',
  'dashboard.delta.noChange',
  'dashboard.delta.noComparison',
  'dashboard.delta.more',
  'dashboard.delta.less',
  'dashboard.categories.other',
  'dashboard.budgets.title',
  'dashboard.budgets.onTrack',
  'dashboard.budgets.close',
  'dashboard.budgets.over',
  'dashboard.budgets.used',
  'dashboard.groups.title',
  'dashboard.groups.owedToYou',
  'dashboard.groups.youOwe',
  'dashboard.groups.open',
  'dashboard.insight.above',
  'dashboard.insight.below',
  'dashboard.insight.inLine',
  'dashboard.insight.shareOnly',
  'dashboard.firstSteps.title',
  'dashboard.firstSteps.createAccount',
  'dashboard.firstSteps.recordMovement',
  'dashboard.firstSteps.done',
  'dashboard.states.loading',
  'dashboard.states.error',
  'dashboard.states.offline',
  'dashboard.states.outOfDate',
  'dashboard.states.retry',
  'dashboard.queue.failedMovements',
  'dashboard.queue.failedGroupChanges',
  'dashboard.queue.groupConflicts',
  'dashboard.hero.tabs.label',
  'dashboard.hero.tabs.total',
  'dashboard.hero.tabs.ars',
  'dashboard.hero.tabs.usd',
  'dashboard.hero.tabs.investments',
  'dashboard.hero.label.total',
  'dashboard.hero.label.ars',
  'dashboard.hero.label.usd',
  'dashboard.hero.label.investments',
  'dashboard.hero.detail.total',
  'dashboard.hero.detail.money',
  'dashboard.hero.detail.investments',
  'dashboard.hero.left',
  'dashboard.hero.short',
  'dashboard.hero.inPesos',
  'dashboard.hero.withAvailable',
  'dashboard.hero.rate',
  'dashboard.hero.conversionUnavailable',
  'dashboard.hero.holdingsWithoutPrice',
  'dashboard.hero.actions.label',
  'dashboard.hero.actions.expense',
  'dashboard.hero.actions.income',
  'dashboard.hero.actions.transfer',
  'dashboard.hero.actions.exchange',
  'dashboard.hero.actions.investments',
  'dashboard.hero.rateTypes.oficial',
  'dashboard.hero.rateTypes.blue',
  'dashboard.hero.rateTypes.mep',
  'dashboard.hero.rateTypes.ccl',
  'dashboard.hero.rateTypes.mayorista',
  'dashboard.hero.rateTypes.cripto',
  'dashboard.hero.rateTypes.tarjeta',
  'dashboard.toPay.title',
  'dashboard.toPay.total',
  'dashboard.toPay.empty',
  'dashboard.toPay.payment',
  'dashboard.toPay.statement',
  'dashboard.toPay.overdue',
  'dashboard.toPay.today',
  'dashboard.toPay.due',
  'dashboard.toPay.notFromAvailable',
  'dashboard.toPay.automatic',
  'dashboard.toPay.record',
  'dashboard.toPay.recordLabel',
  'dashboard.toPay.confirm',
  'dashboard.toPay.confirmLabel',
  'dashboard.toPay.showAll',
  'dashboard.spending.title',
  'dashboard.spending.empty',
  'dashboard.spending.topLabel',
  'dashboard.spending.open',
  'dashboard.spending.viewReport',
  'app.amounts.hide',
  'app.amounts.show',
  'ui.hiddenAmount',
  'theme.system',
];

/** Required keys missing from a flattened catalog, or present with an empty value. */
function problems(flat: Record<string, string>): string[] {
  return REQUIRED.flatMap((key) => {
    const value = flat[key];
    if (value === undefined) return [`${key} is missing`];
    return value.trim() === '' ? [`${key} is empty`] : [];
  });
}

describe('dashboard catalog (AC-47)', () => {
  it.each(['es', 'en'])('has every dashboard key in %s, none empty', (locale) => {
    expect(problems(flatten(load(locale)))).toEqual([]);
  });

  it('has the same dashboard keys in both languages', () => {
    const only = (locale: string) =>
      Object.keys(flatten(load(locale)))
        .filter((key) => key.startsWith('dashboard.') || key === 'theme.system')
        .sort();
    expect(only('es')).toEqual(only('en'));
  });

  it('error: a catalog with a missing key or an empty value fails the check', () => {
    const flat = flatten(load('en'));
    const withoutTitle = { ...flat };
    delete withoutTitle['dashboard.title'];
    expect(problems(withoutTitle)).toEqual(['dashboard.title is missing']);
    expect(problems({ ...flat, 'dashboard.states.retry': ' ' })).toEqual([
      'dashboard.states.retry is empty',
    ]);
  });
});
