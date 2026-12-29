// @vitest-environment happy-dom
import { screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DeltaChip } from '../src/features/dashboard/components/delta-chip';
import { MonthNotice } from '../src/features/dashboard/components/month-notice';
import { CATALOGS, renderApp } from './support/render-app';

const { es, en } = CATALOGS;
const flat = (value: string) => value.replace(/\s+/g, ' ');
type Catalog = typeof en | typeof es;
const more = (catalog: Catalog, percent: string) =>
  catalog.dashboard.delta.more.replace('{percent}', percent);
const less = (catalog: Catalog, percent: string) =>
  catalog.dashboard.delta.less.replace('{percent}', percent);
const text = () => flat(document.body.textContent);
const chips = () => [...document.querySelectorAll<HTMLElement>('[data-slot="badge"]')];

describe('DeltaChip', () => {
  it('says how the month compares with the previous one, for expenses and income (AC-08)', () => {
    renderApp(
      <>
        <DeltaChip change={20} kind="expense" locale="en" />
        <DeltaChip change={20} kind="income" locale="en" />
      </>,
      { locale: 'en' },
    );
    const [expense, income] = chips().map((chip) => flat(chip.textContent));
    expect(expense).toContain(more(en, '20%'));
    expect(income).toContain(more(en, '20%'));
  });

  it('reads the no-comparison word for a null change (AC-09)', () => {
    renderApp(<DeltaChip change={null} kind="net" locale="en" />, { locale: 'en' });
    const chip = chips()[0];
    expect(chip?.textContent).toContain(en.dashboard.delta.noComparison);
    expect(chip?.textContent).not.toContain('NaN');
  });

  it('uses the success, destructive and outline variants', () => {
    renderApp(
      <>
        <DeltaChip change={5} kind="income" locale="en" />
        <DeltaChip change={5} kind="expense" locale="en" />
        <DeltaChip change={0} kind="net" locale="en" />
        <DeltaChip change={null} kind="net" locale="en" />
      </>,
      { locale: 'en' },
    );
    const [fav, unfav, zero, none] = chips();
    expect(fav?.className).toContain('text-success');
    expect(unfav?.className).toContain('text-destructive');
    expect(zero?.className).toContain('bg-card');
    expect(none?.className).toContain('bg-card');
    expect(zero?.textContent).toContain(en.dashboard.delta.noChange);
  });

  it('says the direction in words in every variant without any stylesheet (NFR-04)', () => {
    const said = { 20: more(en, '20%'), [-5]: less(en, '5%'), 0: en.dashboard.delta.noChange };
    for (const kind of ['expense', 'income', 'net'] as const) {
      for (const change of [20, -5, 0, null] as const) {
        const html = renderToStaticMarkup(
          <NextIntlClientProvider locale="en" messages={en}>
            <DeltaChip change={change} kind={kind} locale="en" />
          </NextIntlClientProvider>,
        );
        const visible = html.replace(/<[^>]*>/g, '');
        expect(visible, `${kind} ${change}`).toBe(
          change === null ? en.dashboard.delta.noComparison : said[change],
        );
        expect(html).not.toContain('aria-hidden');
      }
    }
  });

  it('says less for a drop, whatever the kind', () => {
    renderApp(
      <>
        <DeltaChip change={-5} kind="expense" locale="en" />
        <DeltaChip change={-5} kind="net" locale="en" />
      </>,
      { locale: 'en' },
    );
    const [expense, net] = chips().map((chip) => chip.textContent);
    expect(expense).toContain(less(en, '5%'));
    expect(net).toContain(less(en, '5%'));
  });

  it('renders Spanish words (AC-47)', () => {
    renderApp(<DeltaChip change={20} kind="expense" locale="es" />, { locale: 'es' });
    expect(text()).toContain(more(es, '20%'));
  });
});

describe('MonthNotice', () => {
  it('shows the count and the reason when shares are left out (AC-32)', () => {
    renderApp(<MonthNotice count={3} />, { locale: 'en' });
    const note = screen.getByRole('note');
    expect(
      within(note).getByText(/3 shares, installment purchases or refunds are left out/),
    ).toBeTruthy();
    expect(note.textContent).toContain(en.dashboard.month.leftOutReason);
  });

  it('shows nothing and no error for a count of 0 (AC-32)', () => {
    const { container } = renderApp(<MonthNotice count={0} />, { locale: 'en' });
    expect(container.textContent).toBe('');
  });

  it('renders in Spanish', () => {
    renderApp(<MonthNotice count={1} />, { locale: 'es' });
    expect(text()).toContain(es.dashboard.month.leftOutReason);
  });
});
