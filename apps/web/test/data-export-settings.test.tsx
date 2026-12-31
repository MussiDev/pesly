// @vitest-environment happy-dom
import { DATA_EXPORT_SECTIONS } from '@pesly/shared';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataExportSettings } from '../src/features/data-export/components/data-export-settings';
import { ExportPreview } from '../src/features/data-export/components/export-preview';
import { previewRange, requestedPeriod } from '../src/features/data-export/export-period';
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
  goals: [],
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

function renderSettings(
  props: Partial<Parameters<typeof DataExportSettings>[0]> = {},
  options?: Parameters<typeof renderApp>[1],
) {
  const handlers = {
    onPeriodChange: vi.fn(),
    onFormatChange: vi.fn(),
    onSectionsChange: vi.fn(),
    onDownload: vi.fn(),
  };
  renderApp(
    <DataExportSettings
      period={{ kind: 'months', months: 3 }}
      periodInvalid={false}
      format="json"
      sections={[...DATA_EXPORT_SECTIONS]}
      status={{ kind: 'idle' }}
      offline={false}
      {...handlers}
      {...props}
    />,
    options,
  );
  return handlers;
}

describe('DataExportSettings', () => {
  it('offers 1, 3, 6 and 12 months and a range, with the given one checked (AC-01)', () => {
    renderSettings();
    const months = within(screen.getByRole('radiogroup', { name: t.period.label }));
    expect(months.getAllByRole('radio').map((option) => option.getAttribute('value'))).toEqual([
      '1',
      '3',
      '6',
      '12',
      'custom',
    ]);
    expect(radio('3 meses').checked).toBe(true);
    expect(radio('1 mes').checked).toBe(false);
  });

  it('reports the picked period, section and format', async () => {
    const handlers = renderSettings();
    await userEvent.click(radio('12 meses'));
    await userEvent.click(screen.getByRole('checkbox', { name: es.app.nav.budgets }));
    await userEvent.click(radio('CSV'));
    await userEvent.click(button(t.sections.none));
    expect(handlers.onPeriodChange).toHaveBeenCalledWith({ kind: 'months', months: 12 });
    expect(handlers.onSectionsChange).toHaveBeenNthCalledWith(
      1,
      DATA_EXPORT_SECTIONS.filter((section) => section !== 'budgets'),
    );
    expect(handlers.onSectionsChange).toHaveBeenNthCalledWith(2, []);
    expect(handlers.onFormatChange).toHaveBeenCalledWith('csv');
  });

  it('disables the button while preparing, offline, without sections or with a wrong range', () => {
    const states = [
      { status: { kind: 'pending' } },
      { offline: true },
      { sections: [] },
      {
        period: { kind: 'custom', from: '2026-12-01', to: '2026-01-01' },
        periodInvalid: true,
      },
    ] as const;
    for (const state of states) {
      renderSettings(state);
      const name = 'status' in state ? t.actions.downloading : t.actions.download;
      expect(button(name).disabled).toBe(true);
      cleanup();
    }
  });

  it('says why a range is refused', () => {
    renderSettings({
      period: { kind: 'custom', from: '2026-12-01', to: '2026-01-01' },
      periodInvalid: true,
    });
    expect(screen.getByRole('alert').textContent).toContain('24 meses');
  });

  it('shows the English copy', () => {
    renderSettings(
      {
        period: { kind: 'months', months: 1 },
        status: { kind: 'done', fileName: 'pesly-export-2026-12-19.json' },
      },
      { locale: 'en' },
    );
    expect(radio('1 month').checked).toBe(true);
    expect(screen.getByText('Done: pesly-export-2026-12-19.json was downloaded.')).toBeTruthy();
    expect(button(en.dataExport.actions.download).disabled).toBe(false);
  });
});

const TAKEN = {
  id: '11111111-1111-4111-8111-111111111111',
  from: '2026-09-01',
  to: '2026-12-19',
  sections: ['movements', 'goals'],
  format: 'json',
  createdAt: '2026-12-19T15:00:00.000Z',
};
const RECORDED = { status: 201, body: { exports: [TAKEN] } };

describe('DataExportSettingsContainer', () => {
  it('downloads the 3-month export as pesly-export-<today>.json and remembers it (AC-05)', async () => {
    setOnline(true);
    const { calls } = stubApi({
      'GET /data-export?months=3': { status: 200, body: EXPORT },
      'POST /data-export/recent': RECORDED,
    });
    renderApp(<DataExportSettingsContainer />);

    await userEvent.click(button(t.actions.download));

    expect(
      await screen.findByText('Listo: se descargó pesly-export-2026-12-19.json.'),
    ).toBeTruthy();
    expect(clicked).toHaveLength(1);
    expect(clicked[0]?.download).toBe('pesly-export-2026-12-19.json');
    expect(blobs[0]?.type).toBe('application/json');
    expect(JSON.parse(await (blobs[0] as Blob).text())).toEqual(EXPORT);
    expect(await screen.findByText(/JSON · 2 secciones/)).toBeTruthy();
    expect(calls.map(({ path, body }) => ({ path, body }))).toEqual([
      { path: '/data-export?months=3', body: undefined },
      {
        path: '/data-export/recent',
        body: {
          from: '2026-09-01',
          to: '2026-12-19',
          sections: [...DATA_EXPORT_SECTIONS],
          format: 'json',
        },
      },
    ]);
  });

  it('leaves the sections not chosen out of the file', async () => {
    setOnline(true);
    stubApi({
      'GET /data-export?months=3': { status: 200, body: EXPORT },
      'POST /data-export/recent': RECORDED,
    });
    renderApp(<DataExportSettingsContainer />);

    await userEvent.click(button(t.sections.none));
    await userEvent.click(screen.getByRole('checkbox', { name: es.app.nav.movements }));
    await userEvent.click(button(t.actions.download));
    await screen.findByText(/se descargó/);

    const file = JSON.parse(await (blobs[0] as Blob).text()) as object;
    expect(file).toHaveProperty('movements');
    expect(file).toHaveProperty('profile');
    expect(file).not.toHaveProperty('accounts');
    expect(file).not.toHaveProperty('goals');
  });

  it('asks for the picked months or the two dates', async () => {
    setOnline(true);
    const { calls } = stubApi({});
    renderApp(<DataExportSettingsContainer />);

    await userEvent.click(radio('6 meses'));
    await userEvent.click(button(t.actions.download));
    await screen.findByText(t.errors.failed);
    await userEvent.click(radio(t.period.custom));
    fireEvent.change(screen.getByLabelText(t.period.from), { target: { value: '2025-10-01' } });
    expect(button(t.actions.download).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(t.period.to), { target: { value: '2025-10-31' } });
    await userEvent.click(button(t.actions.download));

    await waitFor(() => {
      expect(calls.map((call) => call.path)).toEqual([
        '/data-export?months=6',
        '/data-export?from=2025-10-01&to=2025-10-31',
      ]);
    });
  });

  it('makes a recent export again and previews the period', async () => {
    setOnline(true);
    const { calls } = stubApi({
      'GET /data-export/recent': { status: 200, body: { exports: [TAKEN] } },
      'GET /data-export?from=2026-09-01&to=2026-12-19': { status: 200, body: EXPORT },
      'POST /data-export/recent': RECORDED,
    });
    renderApp(<DataExportSettingsContainer />);

    // The preview first, the recent list second: both load when they come into view.
    const loads = screen.getAllByRole('button', { name: es.fynix.load });
    for (const load of loads) await userEvent.click(load);
    await userEvent.click(await screen.findByRole('button', { name: /Descargar de nuevo/ }));

    expect(await screen.findByText(/se descargó/)).toBeTruthy();
    expect(calls.some((call) => call.path.startsWith('/reports/income-expenses?from='))).toBe(true);
  });

  it('shows an error and keeps the button enabled when the export fails (AC-06)', async () => {
    setOnline(true);
    stubApi({ 'GET /data-export?months=3': { status: 500, body: { code: 'INTERNAL' } } });
    renderApp(<DataExportSettingsContainer />);

    await userEvent.click(button(t.actions.download));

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

    await userEvent.click(button(t.actions.download));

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

describe('ExportPreview', () => {
  const report = {
    currency: 'ARS' as const,
    from: '2026-11-01',
    to: '2026-12-19',
    months: [
      { month: '2026-11', income: '100000', expenses: '40000' },
      { month: '2026-12', income: '0', expenses: '2500' },
    ],
    unconvertedShareCount: 0,
    unconvertedInstallmentCount: 0,
    unconvertedRefundCount: 0,
  };

  it('draws a column per month and says when it shows only the last ones', () => {
    renderApp(<ExportPreview report={report} clamped />);
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByText('Mostramos los últimos 2 meses del período.')).toBeTruthy();
  });

  it('says so when nothing happened', () => {
    renderApp(
      <ExportPreview
        report={{ ...report, months: [{ month: '2026-12', income: '0', expenses: '0' }] }}
        clamped={false}
      />,
    );
    expect(screen.getByText(t.preview.empty)).toBeTruthy();
  });
});

describe('export periods', () => {
  const TODAY = '2026-12-19';

  it('refuses dates that are missing, crossed, future or too far apart (sad path)', () => {
    for (const [from, to] of [
      ['', ''],
      ['2026-12-10', '2026-12-01'],
      ['2026-12-20', '2026-12-31'],
      ['2024-12-01', '2026-12-01'],
    ] as const) {
      expect(requestedPeriod({ kind: 'custom', from, to }, TODAY)).toBeNull();
    }
  });

  it('previews at most the last twelve months', () => {
    expect(previewRange({ months: 3 }, TODAY)).toEqual({
      from: '2026-09-01',
      to: TODAY,
      clamped: false,
    });
    expect(previewRange({ months: 12 }, TODAY)).toEqual({
      from: '2026-01-01',
      to: TODAY,
      clamped: true,
    });
    expect(previewRange({ from: '2026-12-05', to: '2026-12-31' }, TODAY)).toEqual({
      from: '2026-12-05',
      to: TODAY,
      clamped: false,
    });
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
