// @vitest-environment happy-dom
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SpendingCard } from '../src/features/dashboard/components/spending-card';
import { CardPurchasesNote } from '../src/components/card-purchases-note';
import { formatShortDate } from '../src/features/credit-cards/format-dates';
import { formatMoney } from '../src/lib/format-amount';
import { dashboardView } from './support/dashboard-view';
import { CATALOGS, renderApp } from './support/render-app';

const { en, es } = CATALOGS;
const text = (value: string) => value.replace(/\s+/g, ' ');

const MONTH = dashboardView().month;

const owes = (value: bigint, currency: 'ARS' | 'USD' = 'ARS') => ({ currency, value });

describe('SpendingCard pending card note (FEAT-015)', () => {
  it('shows the amount, the next due date and the rule in Spanish', () => {
    renderApp(
      <SpendingCard
        locale="es"
        currency="ARS"
        categories={[]}
        month={{
          ...MONTH,
          pendingCard: { amounts: [owes(15000000n)], nextDueDate: '2026-11-05' },
        }}
      />,
    );

    const note = screen.getByRole('note');
    expect(text(note.textContent)).toContain(text(formatMoney(15000000n, 'ARS', 'es')));
    expect(note.textContent).toContain(
      es.dashboard.month.pendingCard.due.replace('{date}', formatShortDate('2026-11-05', 'es')),
    );
    expect(note.textContent).toContain(es.dashboard.month.pendingCard.reason);
  });

  it('shows each currency apart, in English', () => {
    renderApp(
      <SpendingCard
        locale="en"
        currency="USD"
        categories={[]}
        month={{
          ...MONTH,
          pendingCard: {
            amounts: [owes(1000n), owes(2000n, 'USD')],
            nextDueDate: '2026-11-05',
          },
        }}
      />,
      { locale: 'en' },
    );

    const note = text(screen.getByRole('note').textContent);
    expect(note).toContain(
      `${text(formatMoney(1000n, 'ARS', 'en'))} + ${text(formatMoney(2000n, 'USD', 'en'))}`,
    );
    expect(screen.getByText(en.dashboard.month.pendingCard.reason)).toBeDefined();
  });

  it('shows no pending note when nothing is pending', () => {
    const { container } = renderApp(
      <SpendingCard
        locale="es"
        currency="ARS"
        categories={[]}
        month={{ ...MONTH, pendingCard: { amounts: [], nextDueDate: null } }}
      />,
    );

    expect(container.querySelector('[data-slot="pending-card-note"]')).toBeNull();
  });

  it('omits the due date line when there is none', () => {
    renderApp(
      <SpendingCard
        locale="es"
        currency="ARS"
        categories={[]}
        month={{ ...MONTH, pendingCard: { amounts: [owes(10n)], nextDueDate: null } }}
      />,
    );

    expect(screen.getByRole('note').textContent).not.toContain('Próximo vencimiento');
  });
});

describe('CardPurchasesNote (P-08)', () => {
  it('states that a card purchase counts as spent on its date', () => {
    renderApp(<CardPurchasesNote />);

    expect(screen.getByText(es.cardPurchasesNote.text)).toBeDefined();
  });
});
