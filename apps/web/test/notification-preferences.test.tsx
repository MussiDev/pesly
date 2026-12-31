// @vitest-environment happy-dom
import { DEFAULT_NOTIFICATION_PREFERENCES } from '@pesly/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { checkedHours, minutesToTime } from '../src/features/notifications/active-hours';
import { NotificationPreferencesContainer } from '../src/features/notifications/containers/notification-preferences-container';
import { CATALOGS, renderApp, stubApi } from './support/render-app';

const { es } = CATALOGS;
const t = es.notifications;
const ALL = DEFAULT_NOTIFICATION_PREFERENCES;
const answer = (body: object) => ({ status: 200, body });

const toggle = (name: string) => screen.findByRole('switch', { name });

describe('NotificationPreferencesContainer', () => {
  it('saves a kind as soon as it is turned off', async () => {
    const { calls } = stubApi({
      'GET /push/preferences': answer(ALL),
      'PUT /push/preferences': answer({ ...ALL, cards: false }),
    });
    renderApp(<NotificationPreferencesContainer />);

    await userEvent.click(await toggle(t.preferences.kinds.cards.title));

    expect(await screen.findByText(t.preferences.saved)).toBeDefined();
    expect(calls.at(-1)?.body).toEqual({ ...ALL, cards: false });
    expect((await toggle(t.preferences.kinds.cards.title)).getAttribute('aria-checked')).toBe(
      'false',
    );
  });

  it('puts the switch back when it could not be saved (sad path)', async () => {
    stubApi({
      'GET /push/preferences': answer(ALL),
      'PUT /push/preferences': { status: 500, body: { code: 'INTERNAL' } },
    });
    renderApp(<NotificationPreferencesContainer />);

    await userEvent.click(await toggle(t.preferences.kinds.groups.title));

    expect((await screen.findByRole('alert')).textContent).toBe(t.preferences.failed);
    expect((await toggle(t.preferences.kinds.groups.title)).getAttribute('aria-checked')).toBe(
      'true',
    );
  });

  it('limits the hours, changes them and refuses less than an hour', async () => {
    const limited = { ...ALL, activeHours: { from: 540, to: 1260 } };
    const later = { ...ALL, activeHours: { from: 540, to: 1320 } };
    const { calls } = stubApi({
      'GET /push/preferences': answer(ALL),
      'PUT /push/preferences': [answer(limited), answer(later)],
    });
    renderApp(<NotificationPreferencesContainer />);

    await userEvent.click(await toggle(t.hours.toggle));
    const to = await screen.findByLabelText<HTMLInputElement>(t.hours.to);
    expect(to.value).toBe('21:00');
    await waitFor(() => {
      expect(screen.getByRole<HTMLButtonElement>('button', { name: t.hours.submit }).disabled).toBe(
        false,
      );
    });
    fireEvent.change(to, { target: { value: '09:30' } });
    await userEvent.click(screen.getByRole('button', { name: t.hours.submit }));
    expect(screen.getByRole('alert').textContent).toBe(t.hours.invalid);
    fireEvent.change(to, { target: { value: '22:00' } });
    await userEvent.click(screen.getByRole('button', { name: t.hours.submit }));

    await waitFor(() => {
      expect(calls.filter((call) => call.method === 'PUT').map((call) => call.body)).toEqual([
        limited,
        later,
      ]);
    });
  });

  it('offers a retry when the choice cannot be read (sad path)', async () => {
    stubApi({
      'GET /push/preferences': [{ status: 500, body: { code: 'INTERNAL' } }, answer(ALL)],
    });
    renderApp(<NotificationPreferencesContainer />);

    await userEvent.click(await screen.findByRole('button', { name: es.app.retry }));

    expect(await toggle(t.preferences.kinds.recurring.title)).toBeDefined();
  });
});

describe('active hours', () => {
  it('goes from minutes to a time field and back, also past midnight', () => {
    expect(minutesToTime(545)).toBe('09:05');
    expect(checkedHours('22:00', '06:30')).toEqual({ from: 1320, to: 390 });
  });

  it('refuses an empty field (sad path)', () => {
    expect(checkedHours('', '10:00')).toBeNull();
  });
});
