// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { DashboardScreen } from '../src/features/dashboard/components/dashboard-screen';
import type { DashboardView } from '../src/features/dashboard/dashboard-view';
import { dashboardView } from './support/dashboard-view';
import { CATALOGS, renderApp } from './support/render-app';

const { en, es } = CATALOGS;

function view(leftOutCount: number): DashboardView {
  const base = dashboardView();
  return { ...base, month: { ...base.month, leftOutCount } };
}

function renderScreen(leftOutCount: number, locale: 'en' | 'es' = 'en') {
  return renderApp(<DashboardScreen locale={locale} view={view(leftOutCount)} queue={[]} />, {
    locale,
  });
}

describe('DashboardScreen month notice (FR-16, AC-32)', () => {
  it('says how many shares or installments are left out of the month', () => {
    const { container } = renderScreen(3);
    expect(container.textContent).toContain(
      '3 shares, installment purchases or refunds are left out.',
    );
    expect(container.textContent).toContain(en.dashboard.month.leftOutReason);
    const spending = container.querySelector('[data-dashboard-slot="spending"]');
    expect(spending?.querySelector('[role="note"]')).not.toBeNull();
  });

  it('renders nothing when none is left out', () => {
    const { container } = renderScreen(0);
    expect(container.querySelector('[role="note"]')).toBeNull();
  });

  it('says it in Spanish with the Spanish interface', () => {
    const { container } = renderScreen(0, 'es');
    expect(container.textContent).toContain(es.cardPurchasesNote.text);
  });

  it('says in which month a card purchase counts, with or without anything left out', () => {
    const left = renderScreen(3);
    expect(left.container.textContent).toContain(en.cardPurchasesNote.text);
    left.unmount();
    const none = renderScreen(0);
    expect(none.container.textContent).toContain(en.cardPurchasesNote.text);
    expect(none.container.querySelector('[data-slot="card-purchases-note"]')).not.toBeNull();
  });
});
