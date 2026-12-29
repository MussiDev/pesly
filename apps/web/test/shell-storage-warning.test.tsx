// @vitest-environment happy-dom
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '../src/components/theme-provider';
import { AuthenticatedShellContainer } from '../src/features/shell/containers/authenticated-shell-container';
import type * as DeviceCopy from '../src/lib/local-store/device-copy';
import { notifyQueueChanged } from '../src/lib/sync/sync-events';
import { CATALOGS, renderApp, stubApi, type TestLocale } from './support/render-app';

const readQueueCounts = vi.hoisted(() => vi.fn());
const readGroupQueueCounts = vi.hoisted(() => vi.fn());
vi.mock('../src/lib/local-store/device-copy', async (original) => ({
  ...(await original<typeof DeviceCopy>()),
  readQueueCounts,
}));
vi.mock('../src/lib/sync/group-queue-counts', () => ({ readGroupQueueCounts }));

const { es, en } = CATALOGS;

const original = Object.getOwnPropertyDescriptor(navigator, 'storage');

function setStorage(value: unknown): void {
  Object.defineProperty(navigator, 'storage', { value, configurable: true });
}

function denied(persist = vi.fn().mockResolvedValue(false)) {
  setStorage({ persisted: vi.fn().mockResolvedValue(false), persist });
}

function queued(movements: { pending?: number; failed?: number }) {
  readQueueCounts.mockResolvedValue({ pending: 0, failed: 0, ...movements });
}

function groupQueued(groups: { pending?: number; failed?: number; conflict?: number }) {
  readGroupQueueCounts.mockResolvedValue({ pending: 0, failed: 0, conflict: 0, ...groups });
}

function renderShell(locale: TestLocale = 'es') {
  return renderApp(
    <ThemeProvider>
      <AuthenticatedShellContainer>
        <p>private content</p>
      </AuthenticatedShellContainer>
    </ThemeProvider>,
    { locale },
  );
}

/** The shell is up and what the device holds has been read. */
async function settled() {
  await screen.findByText('private content');
  await waitFor(() => {
    expect(readGroupQueueCounts).toHaveBeenCalled();
  });
  await act(() => new Promise((resolve) => setTimeout(resolve, 30)));
}

beforeEach(() => {
  queued({});
  groupQueued({});
  denied();
  stubApi({
    'GET /auth/session': {
      status: 200,
      body: {
        user: {
          id: 'u1',
          email: 'ana@example.com',
          emailVerified: true,
          language: 'es',
          timeZone: 'America/Argentina/Buenos_Aires',
        },
      },
    },
  });
});

afterEach(() => {
  if (original) Object.defineProperty(navigator, 'storage', original);
  else Reflect.deleteProperty(navigator, 'storage');
  localStorage.clear();
});

describe('storage warning (M5)', () => {
  it('requests persistent storage once the shell is ready (AC-05)', async () => {
    const persist = vi.fn().mockResolvedValue(true);
    denied(persist);
    queued({ pending: 1 });

    renderShell();
    await settled();

    expect(persist).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(es.app.storageWarning)).toBeNull();
  });

  it('makes no second request when the storage is already persistent (AC-05)', async () => {
    const persist = vi.fn();
    setStorage({ persisted: vi.fn().mockResolvedValue(true), persist });
    queued({ pending: 1 });

    renderShell();
    await settled();

    expect(persist).not.toHaveBeenCalled();
    expect(screen.queryByText(es.app.storageWarning)).toBeNull();
  });

  it('says nothing when every change is already on the server', async () => {
    renderShell();
    await settled();

    expect(screen.queryByText(es.app.storageWarning)).toBeNull();
  });

  it.each([
    ['es', es],
    ['en', en],
  ] as const)('warns when a movement is only on this device (%s)', async (locale, catalog) => {
    queued({ pending: 1 });

    renderShell(locale);

    expect(await screen.findByText(catalog.app.storageWarning)).toBeDefined();
  });

  it('warns when a group change is only on this device', async () => {
    groupQueued({ pending: 2 });

    renderShell();

    expect(await screen.findByText(es.app.storageWarning)).toBeDefined();
  });

  it('warns when the request for persistent storage fails (AC-06)', async () => {
    denied(vi.fn().mockRejectedValue(new Error('blocked')));
    queued({ pending: 1 });

    renderShell();

    expect(await screen.findByText(es.app.storageWarning)).toBeDefined();
  });

  it('shows neither a warning nor an error without the Storage API (FR-05)', async () => {
    setStorage(undefined);
    queued({ pending: 1 });

    renderShell();
    await settled();

    expect(screen.queryByText(es.app.storageWarning)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('stays closed while those changes wait, and warns again about later ones', async () => {
    queued({ pending: 1 });
    const first = renderShell();
    await screen.findByText(es.app.storageWarning);
    await userEvent.click(screen.getByRole('button', { name: es.app.storageWarningDismiss }));
    expect(screen.queryByText(es.app.storageWarning)).toBeNull();
    first.unmount();

    renderShell();
    await settled();
    expect(screen.queryByText(es.app.storageWarning)).toBeNull();

    queued({});
    act(() => {
      notifyQueueChanged();
    });
    await act(() => new Promise((resolve) => setTimeout(resolve, 30)));
    queued({ pending: 1 });
    act(() => {
      notifyQueueChanged();
    });

    expect(await screen.findByText(es.app.storageWarning)).toBeDefined();
  });
});

describe('notices about saving and syncing stay visible (M5)', () => {
  it('shows what the server refused, with no storage warning when nothing waits', async () => {
    queued({ failed: 1 });
    groupQueued({ failed: 2, conflict: 3 });

    renderShell();
    await settled();

    expect(screen.getByRole('link', { name: '1 cambio no se sincronizó' })).toBeDefined();
    const status = screen.getByRole('status').textContent;
    expect(status).toContain('2 cambios de grupo no se sincronizaron');
    expect(status).toContain('3 cambios de grupo en conflicto');
    expect(screen.queryByText(es.app.storageWarning)).toBeNull();
  });

  it('keeps them when the storage warning is closed', async () => {
    queued({ pending: 1, failed: 1 });

    renderShell();
    await screen.findByText(es.app.storageWarning);
    await userEvent.click(screen.getByRole('button', { name: es.app.storageWarningDismiss }));

    const status = screen.getByRole('status').textContent;
    expect(status).toContain('1 cambio esperando sincronizarse');
    expect(screen.getByRole('link', { name: '1 cambio no se sincronizó' })).toBeDefined();
  });
});
