// @vitest-environment happy-dom
import { screen } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import MoneyRoute from '../src/app/[locale]/(app)/money/page';
import { writeSessionPointer } from '../src/lib/local-store/session-pointer';
import { CATALOGS, renderApp, stubApi } from './support/render-app';

const { es, en } = CATALOGS;

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  localStorage.clear();
  writeSessionPointer({ userId: '11111111-1111-4111-8111-111111111111', emailVerified: true });
});

describe('My money page', () => {
  it('shows the accounts and the cards on one page, in Spanish', () => {
    stubApi({});
    renderApp(<MoneyRoute />, { locale: 'es' });

    expect(screen.getByRole('heading', { level: 1, name: es.app.nav.myMoney })).toBeDefined();
    expect(screen.getByText(es.app.myMoney.description)).toBeDefined();
    expect(screen.getByRole('region', { name: es.accounts.title })).toBeDefined();
    expect(screen.getByRole('region', { name: es.creditCards.title })).toBeDefined();
  });

  it('speaks English for an English user and asks for both lists', async () => {
    const { calls } = stubApi({});
    renderApp(<MoneyRoute />, { locale: 'en' });

    expect(screen.getByRole('heading', { level: 1, name: en.app.nav.myMoney })).toBeDefined();
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings.slice(0, 2)).toEqual([en.accounts.title, en.creditCards.title]);
    await screen.findAllByRole('alert');
    expect(calls.some((call) => call.path.startsWith('/accounts'))).toBe(true);
    expect(calls.some((call) => call.path.startsWith('/credit-cards'))).toBe(true);
  });
});
