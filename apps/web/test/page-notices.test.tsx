// @vitest-environment happy-dom
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import UnknownPage from '../src/app/[locale]/[...rest]/page';
import NotFound from '../src/app/[locale]/not-found';
import OfflineRoute from '../src/app/[locale]/offline/page';
import { CATALOGS, renderApp } from './support/render-app';

describe('pages that only have something to say', () => {
  it.each(['es', 'en'] as const)('not found speaks %s and leads back into the app', (locale) => {
    const t = CATALOGS[locale].app;
    renderApp(<NotFound />, { locale });

    expect(screen.getByRole('heading', { level: 1, name: t.notFound.title })).toBeDefined();
    expect(screen.getByRole('link', { name: t.notFound.home }).getAttribute('href')).toBe(
      `/${locale}`,
    );
    expect(screen.getByRole('link', { name: t.notFound.movements }).getAttribute('href')).toBe(
      `/${locale}/movements`,
    );
  });

  it('an address no route takes is not found', () => {
    expect(() => {
      UnknownPage();
    }).toThrow(/NEXT_HTTP_ERROR_FALLBACK;404/);
  });

  it.each(['es', 'en'] as const)(
    'the offline page speaks %s, offers to record a movement and tries again',
    async (locale) => {
      const t = CATALOGS[locale].app;
      const reload = vi.spyOn(window.location, 'reload').mockImplementation(() => undefined);
      renderApp(<OfflineRoute />, { locale });

      expect(screen.getByRole('heading', { level: 1, name: t.offlinePage.title })).toBeDefined();
      expect(screen.getByRole('link', { name: t.offlinePage.record }).getAttribute('href')).toBe(
        `/${locale}/movements/new`,
      );
      await userEvent.setup().click(screen.getByRole('button', { name: t.retry }));
      expect(reload).toHaveBeenCalledTimes(1);
      reload.mockRestore();
    },
  );
});
