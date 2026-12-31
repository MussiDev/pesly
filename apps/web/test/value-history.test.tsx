// @vitest-environment happy-dom
import type { NetWorthResponse } from '@pesly/shared';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ValueHistory } from '../src/features/reports/components/value-history';
import { ValueHistoryContainer } from '../src/features/reports/value-history-container';
import { CATALOGS, renderApp, stubApi } from './support/render-app';

const { es } = CATALOGS;

const dates = ['2026-06-30', '2026-07-31', '2026-08-31', '2026-09-30', '2026-10-31', '2026-11-30'];

function response(usd = '0'): NetWorthResponse {
  return {
    currency: 'ARS',
    from: '2026-05-01',
    to: '2026-12-31',
    points: ['2026-05-31', ...dates, '2026-12-31'].map((date, index) => ({
      date,
      ars: '0',
      usd: '0',
      total: '0',
      reason: null,
      investmentsIncomplete: false,
      accounts: { ARS: String((index + 1) * 10_000), USD: usd },
      investments: { ARS: '0', USD: '0' },
    })),
  };
}

const props = { title: 'Saldo', description: 'Por mes', locale: 'es' as const };

describe('ValueHistory', () => {
  it('shows the last six months and how the last one moved, and twelve on request', async () => {
    renderApp(<ValueHistory {...props} response={response()} part="accounts" />);
    const chart = within(screen.getByRole('figure', { name: 'Saldo' }));
    expect(chart.getAllByRole('listitem')).toHaveLength(6);
    // From 700 to 800 pesos: a 14% more, rounded down.
    expect(screen.getByText(/\+\$\s100 este mes \(\+14%\)/)).toBeDefined();
    expect(screen.queryByLabelText(es.reports.history.currency)).toBeNull();

    await userEvent.selectOptions(screen.getByLabelText(es.reports.history.range), '12');
    expect(chart.getAllByRole('listitem')).toHaveLength(8);
  });

  it('shows one currency at a time and never adds them up', async () => {
    renderApp(<ValueHistory {...props} response={response('-500')} part="accounts" />);
    await userEvent.selectOptions(screen.getByLabelText(es.reports.history.currency), 'USD');
    const chart = within(screen.getByRole('figure', { name: 'Saldo' }));
    expect(chart.getAllByRole('listitem')[0]?.textContent).toMatch(/-US\$\s5/);
  });

  it('error: explains portfolios with no stored value, and draws nothing from an API that does not send the parts', () => {
    const { container, unmount } = renderApp(
      <ValueHistory {...props} response={response()} part="investments" />,
    );
    expect(container.textContent).toContain(es.reports.history.investmentsEmpty);
    expect(screen.queryByRole('figure')).toBeNull();
    unmount();
    const old = response();
    const without = {
      ...old,
      points: old.points.map((point) => ({
        ...point,
        accounts: undefined,
        investments: undefined,
      })),
    };
    expect(
      renderApp(<ValueHistory {...props} response={without} part="accounts" />).container
        .textContent,
    ).toBe('');
  });

  it('error: offers a retry when the values do not load, and shows them after it', async () => {
    stubApi({ 'GET /reports/net-worth': [{ status: 500 }, { status: 200, body: response() }] });
    renderApp(<ValueHistoryContainer part="accounts" title="Saldo" description="Por mes" />);
    await userEvent.click(screen.getByRole('button', { name: es.fynix.load }));
    await userEvent.click(await screen.findByRole('button', { name: es.app.retry }));
    expect(await screen.findByRole('figure', { name: 'Saldo' })).toBeDefined();
  });
});
