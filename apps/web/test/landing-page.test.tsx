// @vitest-environment happy-dom
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LandingPage } from '../src/features/landing/components/landing-page';
import { CATALOGS, renderApp } from './support/render-app';

describe.each(['es', 'en'] as const)('landing page (%s)', (locale) => {
  const copy = CATALOGS[locale].landing;

  afterEach(() => {
    vi.useRealTimers();
  });

  it('centres the installment sample on the current month', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-15T12:00:00Z'));

    const { container } = renderApp(<LandingPage />, { locale });

    const month = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' });
    const items = [...container.querySelectorAll('ol > li')];
    expect(items.map((item) => item.firstElementChild?.textContent)).toEqual(
      [9, 10, 11, 12, 13, 14].map((index) => month.format(Date.UTC(2026, index, 1))),
    );
    expect(items[2]?.textContent).toContain(copy.installments.current);
  });

  it('states the message under one main heading', () => {
    renderApp(<LandingPage />, { locale });

    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]?.textContent).toBe(copy.hero.title);
  });

  it('offers to create an account and to sign in', () => {
    renderApp(<LandingPage />, { locale });
    const banner = within(screen.getByRole('banner'));

    expect(banner.getByRole('link', { name: copy.signIn }).getAttribute('href')).toBe(
      `/${locale}/sign-in`,
    );
    for (const link of screen.getAllByRole('link', { name: copy.createAccount })) {
      expect(link.getAttribute('href')).toBe(`/${locale}/register`);
    }
  });

  it('links only to pages that exist', () => {
    const { container } = renderApp(<LandingPage />, { locale });

    const targets = [...container.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    for (const href of targets) {
      expect(['#content', '/es', '/en', `/${locale}/sign-in`, `/${locale}/register`]).toContain(
        href,
      );
    }
  });

  it('names dollars by their code, so they never read as pesos', () => {
    const { container } = renderApp(<LandingPage />, { locale });

    expect(container.textContent).toMatch(/USD\s?60|60\s?USD/);
  });

  it('labels the product samples as example data', () => {
    renderApp(<LandingPage />, { locale });

    expect(screen.getAllByText(copy.sample.badge).length).toBeGreaterThan(0);
  });
});
