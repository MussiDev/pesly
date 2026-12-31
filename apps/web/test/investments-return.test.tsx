// @vitest-environment happy-dom
import type { InvestmentsReturnResponse } from '@pesly/shared';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { InvestmentsReturn } from '../src/features/investments/components/investments-return';
import { InvestmentsReturnContainer } from '../src/features/investments/containers/investments-return-container';
import { CATALOGS, renderApp, stubApi } from './support/render-app';

const { es, en } = CATALOGS;
const copy = es.investments.return;

const AVAILABLE = {
  currency: 'ARS',
  recordedDays: 30,
  status: 'available',
  basisPoints: '1000',
  startValue: '100000',
  endValue: '220000',
  priceChange: '20000',
  contributions: '100000',
  withdrawals: '0',
} as const;

const response = (
  currencies: InvestmentsReturnResponse['currencies'],
  period: InvestmentsReturnResponse['period'] = { from: '2026-10-01', to: '2026-10-31' },
): InvestmentsReturnResponse => ({ windowDays: 30, period, currencies });

const page = () => document.body.textContent.replaceAll(String.fromCharCode(160), ' ');

describe('InvestmentsReturn', () => {
  it('shows the return and separates prices from contributions and withdrawals', () => {
    renderApp(<InvestmentsReturn response={response([AVAILABLE])} language="es" />);

    expect(screen.getByText('+10,00%')).toBeDefined();
    expect(page()).toContain(`${copy.priceChange}+$ 200`);
    expect(page()).toContain(`${copy.contributions}$ 1.000`);
    expect(page()).toContain(`${copy.withdrawals}$ 0`);
    expect(page()).toContain('1 oct 2026');
  });

  it('shows a loss with its sign', () => {
    const loss = { ...AVAILABLE, basisPoints: '-550', priceChange: '-5000' };
    renderApp(<InvestmentsReturn response={response([loss])} language="es" />);
    expect(screen.getByText('-5,50%')).toBeDefined();
  });

  it.each([
    ['insufficient_history', '12'],
    ['incomplete_history', copy.reasons.incomplete_history],
    ['missing_price', copy.reasons.missing_price],
    ['stale_price', copy.reasons.stale_price],
  ] as const)('says there is not enough history for %s and shows no figure', (status, reason) => {
    renderApp(
      <InvestmentsReturn
        response={response([{ currency: 'USD', recordedDays: 12, status }], null)}
        language="es"
      />,
    );
    expect(screen.getByText(copy.notEnough)).toBeDefined();
    expect(page()).toContain(reason);
    expect(page()).not.toMatch(/%|US\$/);
  });

  it('keeps each currency on its own: one with a figure, the other without', () => {
    renderApp(
      <InvestmentsReturn
        response={response([
          AVAILABLE,
          { currency: 'USD', recordedDays: 3, status: 'insufficient_history' },
        ])}
        language="es"
      />,
    );
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      copy.currency.ARS,
      copy.currency.USD,
    ]);
    expect(screen.getByText(copy.notEnough)).toBeDefined();
  });

  it('shows nothing without holdings', () => {
    renderApp(<InvestmentsReturn response={response([], null)} language="es" />);
    expect(screen.queryByRole('heading')).toBeNull();
  });
});

describe('InvestmentsReturnContainer', () => {
  it('reads the return from the API', async () => {
    stubApi({ 'GET /investments/return': { status: 200, body: response([AVAILABLE]) } });
    renderApp(<InvestmentsReturnContainer />, { locale: 'en' });
    await userEvent.setup().click(screen.getByRole('button', { name: en.fynix.load }));
    expect(await screen.findByText('+10.00%')).toBeDefined();
  });

  it('offers a retry when it cannot be read', async () => {
    stubApi({
      'GET /investments/return': [{ status: 500 }, { status: 200, body: response([AVAILABLE]) }],
    });
    renderApp(<InvestmentsReturnContainer />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: es.fynix.load }));
    await user.click(await screen.findByRole('button', { name: es.app.retry }));
    expect(await screen.findByText('+10,00%')).toBeDefined();
  });
});
