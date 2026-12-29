// @vitest-environment happy-dom
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { readAfterCreatePath } from '../src/features/accounts/read-after-create-path';
import { PaymentFormContainer } from '../src/features/recurring/containers/payment-form-container';
import { page } from './support/category-fixtures';
import { CATALOGS, renderApp, stubApi } from './support/render-app';

const { es, en } = CATALOGS;

const emptyAccounts = {
  status: 200,
  body: {
    items: [],
    availableTotals: { ARS: '0', USD: '0' },
    netWorthTotals: { ARS: '0', USD: '0' },
    debtTotals: { ARS: '0', USD: '0' },
    creditCardCount: 0,
    total: 0,
    limit: 100,
    offset: 0,
  },
};

describe('a recurring payment without an account (B6)', () => {
  it.each(['es', 'en'] as const)('offers to create one and come back (%s)', async (locale) => {
    stubApi({
      'GET /accounts?archived=false&limit=100': emptyAccounts,
      'GET /categories?kind=expense&archived=false&limit=100': page([]),
      'GET /profile': {
        status: 200,
        body: {
          displayName: 'Demo',
          email: 'demo@example.test',
          twoFactorEnabled: false,
          deletionReauth: 'password',
          preferences: {
            defaultRateType: 'mep',
            displayCurrency: 'ARS',
            timeZone: 'America/Argentina/Buenos_Aires',
            language: locale,
          },
        },
      },
    });
    renderApp(<PaymentFormContainer />, { locale });
    const catalog = locale === 'es' ? es : en;
    const link = await screen.findByRole('link', { name: catalog.recurring.form.createAccount });
    expect(link.getAttribute('href')).toBe(`/${locale}/accounts/new?for=recurring`);
  });

  it('goes back to the recurring payment once the account exists', () => {
    window.history.replaceState(null, '', '/accounts/new?for=recurring');
    expect(readAfterCreatePath()).toBe('/recurring/new');
  });
});
