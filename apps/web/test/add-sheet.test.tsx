// @vitest-environment happy-dom
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AddSheet } from '../src/features/shell/components/add-sheet';
import { BottomNav } from '../src/features/shell/components/bottom-nav';
import { ADD_OPTIONS } from '../src/features/shell/add-options';
import { CATALOGS, renderApp } from './support/render-app';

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
