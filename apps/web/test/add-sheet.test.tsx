// @vitest-environment happy-dom
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AddSheet } from '../src/features/shell/components/add-sheet';
import { AddSheetContainer } from '../src/features/shell/containers/add-sheet-container';
import { BottomNav } from '../src/features/shell/components/bottom-nav';
import { ADD_OPTIONS } from '../src/features/shell/add-options';
import { CATALOGS, renderApp, stubApi } from './support/render-app';

const { es, en } = CATALOGS;

describe('AddSheet', () => {
  it('offers the six choices in plain words, each with its hint and fixed link', () => {
    renderApp(<AddSheet open onClose={vi.fn()} />, { locale: 'es' });

    const sheet = within(screen.getByRole('dialog', { name: es.app.addSheet.title }));
    const links = sheet.getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/es/movements/new?type=expense',
      '/es/cards',
      '/es/movements/new?type=income',
      '/es/movements/new?type=transfer',
      '/es/movements/new?type=exchange',
      '/es/groups',
    ]);
    for (const option of ADD_OPTIONS) {
      expect(sheet.getByText(es.app.addSheet.options[option.key].title)).toBeDefined();
      expect(sheet.getByText(es.app.addSheet.options[option.key].hint)).toBeDefined();
    }
  });

  it('speaks English for an English user', () => {
    renderApp(<AddSheet open onClose={vi.fn()} />, { locale: 'en' });

    const sheet = within(screen.getByRole('dialog', { name: en.app.addSheet.title }));
    expect(sheet.getByText(en.app.addSheet.options.exchange.title)).toBeDefined();
    expect(sheet.getAllByRole('link')[0]?.getAttribute('href')).toBe(
      '/en/movements/new?type=expense',
    );
  });

  it('stays closed until asked', () => {
    renderApp(<AddSheet open={false} onClose={vi.fn()} />);

    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('closes from its close button, a choice and the backdrop', async () => {
    const onClose = vi.fn();
    renderApp(<AddSheet open onClose={onClose} />);
    const dialog = screen.getByRole('dialog', { name: es.app.addSheet.title });

    await userEvent.click(within(dialog).getByRole('button', { name: es.app.addSheet.close }));
    expect(onClose).toHaveBeenCalledTimes(1);

    await userEvent.click(within(dialog).getAllByRole('link')[0] as HTMLElement);
    expect(onClose).toHaveBeenCalledTimes(2);

    await userEvent.click(dialog);
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('closes the bottom bar sheet when the dialog closes itself, as on Escape', async () => {
    stubApi({ 'GET /credit-cards': 'network-error', 'GET /groups': 'network-error' });
    const { container } = renderApp(<BottomNav />);
    const add = screen.getByRole('button', { name: es.app.nav.addMovement });
    await userEvent.click(add);
    const dialog = container.querySelector<HTMLDialogElement>('[data-slot="add-sheet"]');
    expect(dialog?.open).toBe(true);

    dialog?.close();
    dialog?.dispatchEvent(new Event('close'));

    await vi.waitFor(() => {
      expect(add.getAttribute('aria-expanded')).toBe('false');
    });
    // The sheet is not inside the bar, whose landmark lets taps through.
    expect(container.querySelector('[data-slot="bottom-nav"] [data-slot="add-sheet"]')).toBeNull();
  });
});

function card(id: string, name: string) {
  return {
    id,
    name,
    closingDay: 20,
    dueDay: 5,
    arsAccountId: `${id}-ars`,
    usdAccountId: `${id}-usd`,
    debitArsAccountId: null,
    debitUsdAccountId: null,
    reminderDays: 3,
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

function group(id: string, name: string) {
  return {
    id,
    name,
    defaultRateType: 'mep',
    role: 'admin',
    memberCount: 2,
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('AddSheet card and shared choices (M10)', () => {
  const originalOnline = Object.getOwnPropertyDescriptor(navigator, 'onLine');

  afterEach(() => {
    if (originalOnline) Object.defineProperty(navigator, 'onLine', originalOnline);
    else Reflect.deleteProperty(navigator, 'onLine');
  });

  function answer(cards: ReturnType<typeof card>[], groups: ReturnType<typeof group>[]) {
    return stubApi({
      'GET /credit-cards': { status: 200, body: { items: cards } },
      'GET /groups': { status: 200, body: groups },
    });
  }

  const choice = (key: 'card' | 'shared', catalog = es) =>
    screen.getByRole('link', {
      name: new RegExp(catalog.app.addSheet.options[key].title),
    });

  const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));

  it('is shown at once, with the list links, while nothing has answered', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => undefined)),
    );
    renderApp(<AddSheetContainer open onClose={vi.fn()} />);

    expect(choice('card').getAttribute('href')).toBe('/es/cards');
    expect(choice('shared').getAttribute('href')).toBe('/es/groups');
  });

  it('goes straight to the form with exactly one card and one group', async () => {
    answer([card('c1', 'Visa')], [group('g1', 'Casa')]);
    renderApp(<AddSheetContainer open onClose={vi.fn()} />);

    await waitFor(() => {
      expect(choice('card').getAttribute('href')).toBe('/es/cards/c1/expense');
    });
    await waitFor(() => {
      expect(choice('shared').getAttribute('href')).toBe('/es/groups/g1/expenses/new');
    });
  });

  it('keeps the list links with no card and no group', async () => {
    const { fetch } = answer([], []);
    renderApp(<AddSheetContainer open onClose={vi.fn()} />);
    await waitFor(() => {
      expect(fetch).toHaveBeenCalledTimes(2);
    });
    await settle();

    expect(choice('card').getAttribute('href')).toBe('/es/cards');
    expect(choice('shared').getAttribute('href')).toBe('/es/groups');
  });

  it('asks nothing and keeps the list links without a connection', async () => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    const { fetch } = answer([card('c1', 'Visa')], [group('g1', 'Casa')]);
    renderApp(<AddSheetContainer open onClose={vi.fn()} />);
    await settle();

    expect(fetch).not.toHaveBeenCalled();
    expect(choice('card').getAttribute('href')).toBe('/es/cards');
    expect(choice('shared').getAttribute('href')).toBe('/es/groups');
  });

  it('asks nothing while closed', async () => {
    const { fetch } = answer([], []);
    renderApp(<AddSheetContainer open={false} onClose={vi.fn()} />);
    await settle();

    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    ['es', es],
    ['en', en],
  ] as const)('lets the card be picked inside the sheet (%s)', async (locale, catalog) => {
    answer([card('c1', 'Visa'), card('c2', 'Master')], []);
    const onClose = vi.fn();
    renderApp(<AddSheetContainer open onClose={onClose} />, { locale });
    const user = userEvent.setup();
    await settle();

    choice('card', catalog).focus();
    await user.keyboard('{Enter}');

    const sheet = within(screen.getByRole('dialog', { name: catalog.app.addSheet.pickCard }));
    const links = sheet.getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      `/${locale}/cards/c1/expense`,
      `/${locale}/cards/c2/expense`,
    ]);
    expect(document.activeElement).toBe(links[0]);
    // The list scrolls, which would clip a ring drawn outside the row.
    expect(links[0]?.className).toContain('focus-visible:ring-inset');
    expect(onClose).not.toHaveBeenCalled();

    await user.click(links[1] as HTMLElement);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('goes back from the group list to the option that opened it', async () => {
    answer([], [group('g1', 'Casa'), group('g2', 'Viaje')]);
    renderApp(<AddSheetContainer open onClose={vi.fn()} />);
    const user = userEvent.setup();
    await settle();

    await user.click(choice('shared'));
    expect(screen.getByRole('link', { name: 'Viaje' }).getAttribute('href')).toBe(
      '/es/groups/g2/expenses/new',
    );
    await user.click(screen.getByRole('button', { name: es.app.addSheet.back }));

    expect(screen.getByRole('dialog', { name: es.app.addSheet.title })).toBeDefined();
    expect(document.activeElement).toBe(choice('shared'));
  });

  it('starts again from the choices the next time it opens', async () => {
    answer([], [group('g1', 'Casa'), group('g2', 'Viaje')]);
    const view = renderApp(<AddSheetContainer open onClose={vi.fn()} />);
    await settle();
    await userEvent.click(choice('shared'));

    view.rerender(<AddSheetContainer open={false} onClose={vi.fn()} />);
    view.rerender(<AddSheetContainer open onClose={vi.fn()} />);

    expect(screen.getByRole('dialog', { name: es.app.addSheet.title })).toBeDefined();
  });
});
