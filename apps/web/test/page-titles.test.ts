import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { Metadata } from 'next';
import { createTranslator } from 'next-intl';
import { describe, expect, it, vi } from 'vitest';
import en from '../messages/en.json';
import es from '../messages/es.json';

// Outside React Server Components next-intl ships stubs; this is the server build's behaviour.
vi.mock('next-intl/server', () => ({
  getTranslations: ({ locale }: { locale: 'es' | 'en' }) =>
    Promise.resolve(createTranslator({ locale, messages: locale === 'en' ? en : es })),
}));

const APP = join(__dirname, '..', 'src', 'app', '[locale]');

/** Route to the message of its `h1`; a detail page whose name the server ignores has a generic one. */
const TITLES: Record<string, string> = {
  '(app)/accounts': 'accounts.title',
  '(app)/accounts/new': 'accounts.new.title',
  '(app)/budgets': 'budgets.list.title',
  '(app)/budgets/new': 'budgets.form.createTitle',
  '(app)/budgets/[id]': 'metadata.detail.budget',
  '(app)/budgets/[id]/edit': 'budgets.form.editTitle',
  '(app)/cards': 'creditCards.title',
  '(app)/cards/new': 'creditCards.form.title',
  '(app)/cards/[id]': 'metadata.detail.card',
  '(app)/cards/[id]/expense': 'creditCards.expense.title',
  '(app)/cards/[id]/import': 'creditCards.import.title',
  '(app)/cards/[id]/installments/new': 'creditCards.installments.title',
  '(app)/cards/[id]/payments/new': 'creditCards.payments.title',
  '(app)/categories': 'categories.title',
  '(app)/categories/spending': 'categorySpending.title',
  '(app)/goals': 'goals.list.title',
  '(app)/goals/new': 'goals.form.createTitle',
  '(app)/goals/[id]': 'metadata.detail.goal',
  '(app)/goals/[id]/edit': 'goals.form.editTitle',
  '(app)/groups': 'groups.list.title',
  '(app)/groups/new': 'groups.list.createTitle',
  '(app)/groups/claim': 'groups.join.claim.title',
  '(app)/groups/join': 'groups.join.join.title',
  '(app)/groups/shares': 'groups.shares.title',
  '(app)/groups/[id]': 'metadata.detail.group',
  '(app)/groups/[id]/activity': 'groups.activity.title',
  '(app)/groups/[id]/balances': 'metadata.detail.groupBalances',
  '(app)/groups/[id]/categories': 'groups.categories.title',
  '(app)/groups/[id]/default-split': 'groups.defaultSplit.title',
  '(app)/groups/[id]/expenses': 'groups.expenses.title',
  '(app)/groups/[id]/expenses/new': 'groups.expenses.form.title',
  '(app)/groups/[id]/expenses/[expenseId]/edit': 'groups.edit.expense.title',
  '(app)/groups/[id]/expenses/[expenseId]/link': 'groups.expenses.link.title',
  '(app)/groups/[id]/settlements': 'groups.settlements.title',
  '(app)/groups/[id]/settlements/consolidate': 'groups.consolidate.title',
  '(app)/groups/[id]/settlements/[settlementId]/edit': 'groups.edit.settlement.title',
  '(app)/investments': 'investments.title',
  '(app)/money': 'app.nav.myMoney',
  '(app)/more': 'app.more.title',
  '(app)/movements': 'movements.title',
  '(app)/movements/new': 'movements.new.title',
  '(app)/movements/edit': 'movements.edit.title',
  '(app)/movements/[id]/edit': 'movements.edit.title',
  '(app)/movements/send': 'movements.sendToGroup.title',
  '(app)/notices': 'notices.title',
  '(app)/recurring': 'recurring.title',
  '(app)/recurring/new': 'recurring.list.newPayment',
  '(app)/recurring/[id]': 'metadata.detail.recurringPayment',
  '(app)/reports/categories': 'reports.title',
  '(app)/reports/income-expenses': 'reports.title',
  '(app)/reports/net-worth': 'reports.title',
  '(app)/settings': 'settings.title',
  '(app)/settings/delete-account': 'deleteUser.title',
  '(app)/settings/export': 'dataExport.title',
  '(app)/settings/notifications': 'notifications.title',
  '(app)/settings/profile': 'profile.title',
  '(app)/settings/security': 'security.title',
  '(auth)/check-your-email': 'auth.checkYourEmail.title',
  '(auth)/forgot-password': 'auth.forgotPassword.title',
  '(auth)/register': 'auth.register.title',
  '(auth)/reset-password': 'auth.resetPassword.title',
  '(auth)/sign-in': 'auth.signIn.title',
  '(auth)/sign-in/second-factor': 'auth.secondFactor.title',
  '(auth)/verify-email': 'auth.verifyEmail.title',
  '[...rest]': 'app.notFound.title',
  offline: 'app.offlinePage.title',
};

/** The home belongs to the public root work, `reports` only redirects, the showcase is dev only. */
const UNTITLED = ['(app)', '(app)/reports', 'design-system'];

function routes(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return routes(path);
    return name === 'page.tsx' ? [relative(APP, dir).replaceAll('\\', '/')] : [];
  });
}

function message(catalog: unknown, key: string): unknown {
  return key.split('.').reduce((node, part) => (node as Record<string, unknown>)[part], catalog);
}

interface PageModule {
  generateMetadata: (props: { params: Promise<{ locale: string }> }) => Promise<Metadata>;
}

describe('page titles (M1, WCAG 2.4.2)', () => {
  it('lists every page of the app', () => {
    expect(routes(APP).sort()).toEqual([...Object.keys(TITLES), ...UNTITLED].sort());
  });

  it.each(Object.entries(TITLES))('%s is titled after its heading', async (route, key) => {
    const page = (await import(/* @vite-ignore */ join(APP, route, 'page.tsx'))) as PageModule;
    for (const [locale, catalog] of [
      ['es', es],
      ['en', en],
    ] as const) {
      const metadata = await page.generateMetadata({ params: Promise.resolve({ locale }) });
      expect(metadata.title).toBe(`${String(message(catalog, key))} · Pesly`);
    }
  });
});
