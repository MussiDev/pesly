// @vitest-environment happy-dom
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataExportSettings } from '../src/features/data-export/components/data-export-settings';
import { DataExportSettingsContainer } from '../src/features/data-export/containers/data-export-settings-container';
import { SETTINGS_ITEMS } from '../src/features/shell/nav-items';
import { downloadFile } from '../src/lib/download-file';
import { CATALOGS, renderApp, stubApi } from './support/render-app';

const { es, en } = CATALOGS;
const t = es.dataExport;

const EXPORT = {
  format: 'pesly-export',
  version: 1,
  generatedAt: '2026-12-19T15:00:00.000Z',
  timeZone: 'America/Argentina/Buenos_Aires',
  from: '2026-09-01',
  to: '2026-12-19',
  months: 3,
  units: {
    amounts: 'minor units (cents) as integer strings',
    rates: 'ARS per USD scaled by 10,000 as integer strings',
  },
  profile: {
    displayName: null,
    language: 'es',
    timeZone: 'America/Argentina/Buenos_Aires',
    displayCurrency: 'ARS',
    defaultRateType: 'mep',
  },
  accounts: [],
  categories: [],
  movements: [],
  creditCards: [],
  statements: [],
  installmentPurchases: [],
  groupExpenses: [],
  recurringPayments: [],
  budgets: [],
};

let clicked: HTMLAnchorElement[] = [];
let blobs: Blob[] = [];
const revokeObjectURL = vi.fn();

beforeEach(() => {
  clicked = [];
  blobs = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    clicked.push(this);
  });
  vi.stubGlobal(
    'URL',
    Object.assign(URL, {
      createObjectURL: vi.fn((blob: Blob) => {
        blobs.push(blob);
        return 'blob:export';
      }),
      revokeObjectURL,
    }),
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

function radio(name: string): HTMLInputElement {
  const element = screen.getByRole('radio', { name });
  if (!(element instanceof HTMLInputElement)) throw new Error('not an input');
  return element;
}

function button(name: string): HTMLButtonElement {
  const element = screen.getByRole('button', { name });
  if (!(element instanceof HTMLButtonElement)) throw new Error('not a button');
  return element;
}

function setOnline(online: boolean) {
  Object.defineProperty(navigator, 'onLine', { value: online, configurable: true });
}

describe('settings menu', () => {
  it('lists the export page among the settings (AC-01)', () => {
    expect(SETTINGS_ITEMS.map((item) => item.href)).toContain('/settings/export');
  });
});

describe('DataExportSettings', () => {
  it('offers 1, 3, 6 and 12 months with the given one checked (AC-01)', () => {
    renderApp(
      <DataExportSettings
        months={3}
        status={{ kind: 'idle' }}
        offline={false}
        onMonthsChange={vi.fn()}
        onDownload={vi.fn()}
      />,
    );
    const radios = screen.getAllByRole('radio');
    expect(radios.map((radio) => radio.getAttribute('value'))).toEqual(['1', '3', '6', '12']);
    expect(radio('3 meses').checked).toBe(true);
    expect(radio('1 mes').checked).toBe(false);
  });

  it('reports the picked period', async () => {
    const onMonthsChange = vi.fn();
    renderApp(
      <DataExportSettings
        months={3}
        status={{ kind: 'idle' }}
        offline={false}
        onMonthsChange={onMonthsChange}
        onDownload={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole('radio', { name: '12 meses' }));
    expect(onMonthsChange).toHaveBeenCalledWith(12);
  });

  it('disables the button while preparing and offline', () => {
    const { rerender } = renderApp(
      <DataExportSettings
        months={3}
        status={{ kind: 'pending' }}
        offline={false}
        onMonthsChange={vi.fn()}
        onDownload={vi.fn()}
      />,
    );
    expect(button(t.actions.downloading).disabled).toBe(true);

    rerender(
      <DataExportSettings
        months={3}
        status={{ kind: 'idle' }}
        offline
        onMonthsChange={vi.fn()}
        onDownload={vi.fn()}
      />,
    );
    expect(button(t.actions.download).disabled).toBe(true);
    expect(screen.getByText(t.offline)).toBeTruthy();
  });

  it('shows the English copy', () => {
    renderApp(
      <DataExportSettings
        months={1}
        status={{ kind: 'done', fileName: 'pesly-export-2026-12-19.json' }}
        offline={false}
        onMonthsChange={vi.fn()}
        onDownload={vi.fn()}
      />,
      { locale: 'en' },
    );
    expect(radio('1 month').checked).toBe(true);
    expect(screen.getByText('Done: pesly-export-2026-12-19.json was downloaded.')).toBeTruthy();
    expect(button(en.dataExport.actions.download).disabled).toBe(false);
  });
});

describe('DataExportSettingsContainer', () => {
  it('downloads the 3-month export as pesly-export-<today>.json (AC-05)', async () => {
    setOnline(true);
    const { calls } = stubApi({ 'GET /data-export?months=3': { status: 200, body: EXPORT } });
    renderApp(<DataExportSettingsContainer />);

    await userEvent.click(screen.getByRole('button', { name: t.actions.download }));

    expect(
      await screen.findByText('Listo: se descargó pesly-export-2026-12-19.json.'),
    ).toBeTruthy();
    expect(calls.map((call) => call.path)).toEqual(['/data-export?months=3']);
    expect(clicked).toHaveLength(1);
    expect(clicked[0]?.download).toBe('pesly-export-2026-12-19.json');
    expect(blobs[0]?.type).toBe('application/json');
    expect(JSON.parse(await (blobs[0] as Blob).text())).toEqual(EXPORT);
  });

  it('asks for the picked period', async () => {
    setOnline(true);
    const { calls } = stubApi({
      'GET /data-export?months=6': { status: 200, body: { ...EXPORT, months: 6 } },
    });
    renderApp(<DataExportSettingsContainer />);

    await userEvent.click(screen.getByRole('radio', { name: '6 meses' }));
    await userEvent.click(screen.getByRole('button', { name: t.actions.download }));

    await waitFor(() => {
      expect(calls.map((call) => call.path)).toEqual(['/data-export?months=6']);
    });
  });

  it('shows an error and keeps the button enabled when the export fails (AC-06)', async () => {
    setOnline(true);
    stubApi({ 'GET /data-export?months=3': { status: 500, body: { code: 'INTERNAL' } } });
    renderApp(<DataExportSettingsContainer />);

    await userEvent.click(screen.getByRole('button', { name: t.actions.download }));

    expect((await screen.findByRole('alert')).textContent).toContain(t.errors.failed);
    expect(button(t.actions.download).disabled).toBe(false);
    expect(clicked).toHaveLength(0);
  });

  it('sends a signed-out user to sign in', async () => {
    setOnline(true);
    stubApi({
      'GET /data-export?months=3': { status: 401, body: { code: 'UNAUTHENTICATED', message: 'x' } },
      'POST /auth/refresh': { status: 401, body: { code: 'UNAUTHENTICATED', message: 'x' } },
    });
    const { router } = renderApp(<DataExportSettingsContainer />);

    await userEvent.click(screen.getByRole('button', { name: t.actions.download }));

    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/es/sign-in');
    });
  });

  it('cannot export offline (FR-07)', () => {
    setOnline(false);
    renderApp(<DataExportSettingsContainer />);
    expect(button(t.actions.download).disabled).toBe(true);
    setOnline(true);
  });
});

describe('downloadFile', () => {
  it('clicks a link to an object URL and revokes it', () => {
    downloadFile('{}', 'a.json', 'application/json');
    expect(clicked[0]?.download).toBe('a.json');
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:export');
    expect(document.querySelector('a[download]')).toBeNull();
  });
});
