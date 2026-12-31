// @vitest-environment happy-dom
import type { ProfileResponse } from '@pesly/shared';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import GeneralSettingsPage from '../src/app/[locale]/(app)/settings/page';
import { SettingsTabs } from '../src/features/settings/components/settings-tabs';
import { GeneralSettingsContainer } from '../src/features/settings/containers/general-settings-container';
import { THEME_STORAGE_KEY } from '../src/lib/theme';
import { CATALOGS, renderApp, stubApi } from './support/render-app';

const { es } = CATALOGS;

const profile = (preferences: Partial<ProfileResponse['preferences']> = {}) => ({
  status: 200,
  body: {
    displayName: 'Ana',
    email: 'ana@example.com',
    twoFactorEnabled: false,
    deletionReauth: 'password',
    preferences: {
      defaultRateType: 'blue',
      displayCurrency: 'ARS',
      timeZone: 'America/Argentina/Buenos_Aires',
      language: 'es',
      ...preferences,
    },
  },
});

const field = (label: string) => screen.findByLabelText<HTMLSelectElement>(label);

describe('general settings', () => {
  it('opens under its own title', () => {
    stubApi({ 'GET /profile': profile() });
    renderApp(<GeneralSettingsPage />);
    expect(screen.getByRole('heading', { level: 1, name: es.settings.title })).toBeDefined();
  });

  it('saves one preference at a time, as soon as it is chosen', async () => {
    const { calls } = stubApi({
      'GET /profile': profile(),
      'PATCH /profile': profile({ displayCurrency: 'USD' }),
    });
    renderApp(<GeneralSettingsContainer />);
    await userEvent.selectOptions(await field(es.settings.currency), 'USD');

    expect(await screen.findByText(es.settings.saved)).toBeDefined();
    expect(calls.filter((call) => call.method === 'PATCH').map((call) => call.body)).toEqual([
      { displayCurrency: 'USD' },
    ]);
    expect((await field(es.settings.currency)).value).toBe('USD');
  });

  it('follows the saved language to its own route', async () => {
    stubApi({ 'GET /profile': profile(), 'PATCH /profile': profile({ language: 'en' }) });
    const { router } = renderApp(<GeneralSettingsContainer />);
    await userEvent.selectOptions(await field(es.profile.preferences.language), 'en');
    await waitFor(() => {
      expect(router.replace.mock.lastCall?.[0]).toBe('/en/settings');
    });
  });

  it('error: keeps the previous choice and says why when it was not saved', async () => {
    stubApi({ 'GET /profile': profile(), 'PATCH /profile': 'network-error' });
    renderApp(<GeneralSettingsContainer />);
    await userEvent.selectOptions(await field(es.profile.preferences.defaultRateType), 'mep');

    expect((await screen.findByRole('alert')).textContent).toContain(es.errors.network);
    expect((await field(es.profile.preferences.defaultRateType)).value).toBe('blue');
    expect(screen.queryByText(es.settings.saved)).toBeNull();
  });

  const unauthenticated = { status: 401, body: { code: 'UNAUTHENTICATED' } };

  it('error: goes to sign in when the session is gone on load', async () => {
    stubApi({ 'GET /profile': unauthenticated });
    const { router } = renderApp(<GeneralSettingsContainer />);
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/es/sign-in');
    });
  });

  it('error: goes to sign in when the session is gone on save', async () => {
    stubApi({ 'GET /profile': profile(), 'PATCH /profile': unauthenticated });
    const { router } = renderApp(<GeneralSettingsContainer />);
    await userEvent.selectOptions(await field(es.settings.currency), 'USD');
    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/es/sign-in');
    });
  });

  it('error: offers a retry when the profile did not load', async () => {
    stubApi({ 'GET /profile': [{ status: 500 }, profile()] });
    renderApp(<GeneralSettingsContainer />);
    await userEvent.click(await screen.findByRole('button', { name: es.app.retry }));
    expect((await field(es.settings.currency)).value).toBe('ARS');
  });

  it('applies the theme on this device at once', async () => {
    stubApi({ 'GET /profile': profile() });
    renderApp(<GeneralSettingsContainer />);
    const group = within(await screen.findByRole('radiogroup', { name: es.theme.label }));
    await userEvent.click(group.getByRole('radio', { name: new RegExp(es.theme.dark) }));
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    await userEvent.click(group.getByRole('radio', { name: new RegExp(es.theme.light) }));
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('marks the current tab and reaches every settings page', () => {
    renderApp(<SettingsTabs />, { pathname: '/es/settings/security' });
    const tabs = screen.getAllByRole('link');
    expect(tabs.map((tab) => tab.getAttribute('href'))).toEqual([
      '/es/settings',
      '/es/settings/profile',
      '/es/settings/security',
      '/es/settings/notifications',
      '/es/settings/export',
    ]);
    expect(
      tabs.filter((tab) => tab.getAttribute('aria-current')).map((t) => t.textContent),
    ).toEqual([es.app.nav.security]);
  });
});
