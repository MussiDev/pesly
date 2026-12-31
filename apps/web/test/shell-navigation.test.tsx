// @vitest-environment happy-dom
import { existsSync } from 'node:fs';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import MorePage from '../src/app/[locale]/(app)/more/page';
import { ThemeProvider } from '../src/components/theme-provider';
import { AuthenticatedShell } from '../src/features/shell/components/authenticated-shell';
import { BottomNav } from '../src/features/shell/components/bottom-nav';
import { MoreMenu } from '../src/features/shell/components/more-menu';
import { SignOutAlert } from '../src/features/shell/components/sign-out-alert';
import { SignOutButton } from '../src/features/shell/components/sign-out-button';
import { TopNav } from '../src/features/shell/components/top-nav';
import { MoreContainer } from '../src/features/shell/containers/more-container';
import { isActivePath, isTaskPath } from '../src/features/shell/nav-items';
import { useSignOut } from '../src/features/shell/use-sign-out';
import { enqueueMovement } from '../src/lib/local-store/queue';
import { readSessionPointer, writeSessionPointer } from '../src/lib/local-store/session-pointer';
import { openLocalStore } from '../src/lib/local-store/stores';
import { CATALOGS, renderApp, stubApi } from './support/render-app';

const { es, en } = CATALOGS;

/** The unread badge asks for its own count; these tests are about the other calls. */
const withoutNotices = <T extends { path: string }>(calls: T[]) =>
  calls.filter((call) => !call.path.startsWith('/notices'));

type Slot = 'bottom-nav' | 'top-nav';

function navOf(container: HTMLElement, slot: Slot): HTMLElement {
  const nav = container.querySelector<HTMLElement>(`[data-slot="${slot}"]`);
  if (!nav) throw new Error(`no ${slot} rendered`);
  return nav;
}

describe('SignOutButton', () => {
  it('signs out on click', async () => {
    const onSignOut = vi.fn();
    renderApp(<SignOutButton pending={false} onSignOut={onSignOut} />);

    await userEvent.setup().click(screen.getByRole('button', { name: es.auth.signOut.label }));

    expect(onSignOut).toHaveBeenCalledOnce();
  });

  it('is disabled and says so while signing out', () => {
    renderApp(<SignOutButton pending onSignOut={vi.fn()} />, { locale: 'en' });

    const button = screen.getByRole('button', { name: en.auth.signOut.pending });
    expect(button.hasAttribute('disabled')).toBe(true);
    expect(screen.queryByRole('button', { name: en.auth.signOut.label })).toBeNull();
  });
});

describe('BottomNav (AC-07, AC-08)', () => {
  it('carries the desk breakpoint class contract', () => {
    const { container } = renderApp(<BottomNav />);

    const nav = navOf(container, 'bottom-nav');
    expect(nav.tagName).toBe('NAV');
    expect(nav.classList.contains('desk:hidden')).toBe(true);
    expect(nav.classList.contains('hidden')).toBe(false);
  });

  it('has four destinations around the add action, in this order, with My money and no Groups', () => {
    const { container } = renderApp(<BottomNav />, { locale: 'en' });

    const nav = within(navOf(container, 'bottom-nav'));
    const names = nav.getAllByRole('link').map((link) => link.textContent);
    expect(names).toEqual([
      en.app.nav.home,
      en.app.nav.movements,
      en.app.nav.myMoney,
      en.app.nav.more,
    ]);
    const items = [...navOf(container, 'bottom-nav').querySelectorAll('li')];
    expect(items[2]?.querySelector('button')?.getAttribute('aria-label')).toBe(
      en.app.nav.addMovement,
    );
  });

  it('lists the primary destinations and More, in the current locale', () => {
    const { container } = renderApp(<BottomNav />, { locale: 'en' });

    const nav = within(navOf(container, 'bottom-nav'));
    expect(nav.getByRole('link', { name: en.app.nav.home }).getAttribute('href')).toBe('/en');
    expect(nav.getByRole('link', { name: en.app.nav.movements }).getAttribute('href')).toBe(
      '/en/movements',
    );
    expect(nav.getByRole('link', { name: en.app.nav.myMoney }).getAttribute('href')).toBe(
      '/en/money',
    );
    expect(nav.queryByRole('link', { name: en.app.nav.groups })).toBeNull();
    expect(nav.queryByRole('link', { name: en.app.nav.investments })).toBeNull();
    expect(nav.queryByRole('link', { name: en.app.nav.accounts })).toBeNull();
    expect(nav.getByRole('link', { name: en.app.nav.more }).getAttribute('href')).toBe('/en/more');
  });

  it('keeps a persistent add action that opens the plain-language choices', async () => {
    const { container } = renderApp(<BottomNav />);

    const nav = within(navOf(container, 'bottom-nav'));
    const add = nav.getByRole('button', { name: es.app.nav.addMovement });
    expect(add.getAttribute('aria-haspopup')).toBe('dialog');
    expect(add.getAttribute('aria-expanded')).toBe('false');
    expect(es.app.nav.addMovement).not.toBe(es.movements.list.newMovement);

    await userEvent.click(add);

    expect(add.getAttribute('aria-expanded')).toBe('true');
    const sheet = within(screen.getByRole('dialog', { name: es.app.addSheet.title }));
    expect(
      sheet
        .getByRole('link', { name: new RegExp(es.app.addSheet.options.expense.title) })
        .getAttribute('href'),
    ).toBe('/es/movements/new?type=expense');
  });

  it('respects the device safe area through the pb-safe utility', () => {
    const { container } = renderApp(<BottomNav />);

    expect(navOf(container, 'bottom-nav').classList.contains('pb-safe')).toBe(true);
  });

  it('sits fixed at the bottom as a flat bar with a top border', () => {
    const { container } = renderApp(<BottomNav />);

    const nav = navOf(container, 'bottom-nav');
    expect(nav.classList.contains('fixed')).toBe(true);
    expect(nav.classList.contains('sticky')).toBe(false);
    const pill = nav.querySelector('ul');
    expect(pill?.classList.contains('border-t')).toBe(true);
    expect(pill?.classList.contains('rounded-pill')).toBe(false);
    // On the landmark, so it also paints the home indicator's inset below the buttons.
    expect(nav.classList.contains('bg-card')).toBe(true);
  });

  it('centres a raised circular add button', () => {
    const { container } = renderApp(<BottomNav />);

    const add = within(navOf(container, 'bottom-nav')).getByRole('button', {
      name: es.app.nav.addMovement,
    });
    expect(add.className).toMatch(/size-15/);
    expect(add.className).toMatch(/rounded-pill/);
  });

  it('truncates every label instead of wrapping or overflowing at 360px', () => {
    const { container } = renderApp(<BottomNav />, { locale: 'en' });

    const links = within(navOf(container, 'bottom-nav')).getAllByRole('link');
    const labelled = links.filter((link) => link.getAttribute('aria-label') === null);
    expect(labelled).toHaveLength(4);
    // Four equal slots and the add button must leave "Movimientos" room at 360px: no side padding.
    expect(navOf(container, 'bottom-nav').querySelector('ul')?.className).not.toMatch(/\bgap-/);
    for (const link of labelled) {
      expect(link.className).not.toMatch(/\bpx-/);
      const label = link.querySelector('span:last-of-type');
      expect(label?.classList.contains('truncate'), link.textContent).toBe(true);
      expect(label?.classList.contains('min-w-0')).toBe(true);
      expect(link.classList.contains('min-w-0')).toBe(true);
      expect(link.classList.contains('h-14')).toBe(true);
    }
  });
});

describe('TopNav (AC-11, AC-12)', () => {
  function renderTop(options?: { locale?: 'es' | 'en'; currentPath?: string }) {
    const onSignOut = vi.fn();
    const result = renderApp(
      <ThemeProvider>
        <TopNav currentPath={options?.currentPath} signingOut={false} onSignOut={onSignOut} />
      </ThemeProvider>,
      { locale: options?.locale },
    );
    return { ...result, onSignOut };
  }

  it('carries the hidden desk:flex class contract', () => {
    const { container } = renderTop();

    const nav = navOf(container, 'top-nav');
    expect(nav.tagName).toBe('NAV');
    expect(nav.classList.contains('hidden')).toBe(true);
    expect(nav.classList.contains('desk:flex')).toBe(true);
    expect(nav.classList.contains('desk:hidden')).toBe(false);
  });

  it('is a full-height side menu', () => {
    const { container } = renderTop();

    const nav = navOf(container, 'top-nav');
    expect(nav.classList.contains('h-dvh')).toBe(true);
    expect(nav.classList.contains('w-62')).toBe(true);
  });

  it('stays beside the content, so it never covers a focused or scrolled-to element (AC-40)', () => {
    const { container } = renderTop();

    const nav = navOf(container, 'top-nav');
    expect(nav.classList.contains('sticky')).toBe(true);
    expect(nav.classList.contains('fixed')).toBe(false);
  });

  it('links to every destination of the design, with one entry for the settings', () => {
    const { container } = renderTop({ locale: 'en' });

    const nav = within(navOf(container, 'top-nav'));
    expect(nav.getByRole('link', { name: en.app.nav.categories }).getAttribute('href')).toBe(
      '/en/categories',
    );
    expect(nav.getByRole('link', { name: en.app.nav.myMoney }).getAttribute('href')).toBe(
      '/en/money',
    );
    expect(nav.queryByRole('link', { name: en.app.nav.cards })).toBeNull();
    expect(nav.getByRole('link', { name: en.app.nav.recurring }).getAttribute('href')).toBe(
      '/en/recurring',
    );
    expect(nav.getByRole('link', { name: en.app.nav.settings }).getAttribute('href')).toBe(
      '/en/settings',
    );
    expect(nav.queryByRole('link', { name: en.app.nav.security })).toBeNull();
    for (const key of ['groups', 'budgets', 'goals'] as const) {
      expect(nav.getByRole('link', { name: en.app.nav[key] }).getAttribute('href')).toBe(
        `/en/${key}`,
      );
    }
    for (const key of ['home', 'myMoney', 'movements', 'investments'] as const) {
      const link = nav.getByRole('link', { name: en.app.nav[key] });
      expect(link.className, key).toMatch(/rounded-xl/);
    }
  });

  it('keeps an add action that opens the plain-language choices', async () => {
    const { container } = renderTop({ locale: 'en' });

    await userEvent.click(
      within(navOf(container, 'top-nav')).getByRole('button', { name: en.app.nav.addMovement }),
    );

    const sheet = within(screen.getByRole('dialog', { name: en.app.addSheet.title }));
    expect(
      sheet
        .getByRole('link', { name: new RegExp(en.app.addSheet.options.income.title) })
        .getAttribute('href'),
    ).toBe('/en/movements/new?type=income');
  });

  it('has the theme toggle and a sign-out button that signs out', async () => {
    const { container, onSignOut } = renderTop();

    const nav = within(navOf(container, 'top-nav'));
    const group = within(nav.getByRole('radiogroup', { name: es.theme.label }));
    expect(group.getByRole('radio', { name: es.theme.dark })).toBeDefined();
    await userEvent.setup().click(nav.getByRole('button', { name: es.auth.signOut.label }));
    expect(onSignOut).toHaveBeenCalledOnce();
  });

  it('renders no side navigation and the side navigation source is gone', () => {
    const { container } = renderTop();

    expect(container.querySelector('[data-slot="side-nav"]')).toBeNull();
    expect(
      existsSync(new URL('../src/features/shell/components/side-nav.tsx', import.meta.url)),
    ).toBe(false);
  });
});

describe('current destination (AC-14)', () => {
  function renderShellAt(currentPath: string) {
    return renderApp(
      <ThemeProvider>
        <AuthenticatedShell
          state={{ kind: 'ready' }}
          currentPath={currentPath}
          signingOut={false}
          signOutError={undefined}
          onRetry={vi.fn()}
          onSignOut={vi.fn()}
        >
          <p>private content</p>
        </AuthenticatedShell>
      </ThemeProvider>,
    );
  }

  // [path, link marked in the bottom bar, link marked in the top navigation]
  it.each([
    ['/', '/es', '/es'],
    ['/accounts', '/es/money', '/es/money'],
    ['/cards/abc', '/es/money', '/es/money'],
    ['/money', '/es/money', '/es/money'],
    ['/movements', '/es/movements', '/es/movements'],
    ['/investments', '/es/more', '/es/investments'],
    ['/investments/abc', '/es/more', '/es/investments'],
    ['/groups', '/es/more', '/es/groups'],
    ['/groups/55555555-5555-4555-8555-555555555555', '/es/more', '/es/groups'],
    ['/groups/join', '/es/more', '/es/groups'],
    ['/budgets', '/es/more', '/es/budgets'],
    ['/more', '/es/more', undefined],
    ['/categories', '/es/more', '/es/categories'],
    ['/settings', '/es/more', '/es/settings'],
    ['/settings/profile', '/es/more', '/es/settings'],
    ['/settings/security', '/es/more', '/es/settings'],
    ['/settings/notifications', '/es/more', '/es/settings'],
  ])('on %s the bottom bar marks %s and the top nav %s, one link each', (path, bottom, top) => {
    const { container } = renderShellAt(path);

    const marked = (slot: Slot) =>
      within(navOf(container, slot))
        .queryAllByRole('link')
        .filter((link) => link.getAttribute('aria-current') === 'page')
        .map((link) => link.getAttribute('href'));
    expect(marked('bottom-nav')).toEqual([bottom]);
    expect(marked('top-nav')).toEqual(top ? [top] : []);
  });

  it.each([
    '/accounts/new',
    '/groups/new',
    '/movements/new',
    '/cards/abc/expense',
    '/goals/abc/edit',
  ])(
    'on the task page %s the bottom bar steps aside and the top nav still marks its section',
    (path) => {
      const { container } = renderShellAt(path);

      expect(container.querySelector('[data-slot="bottom-nav"]')).toBeNull();
      expect(container.querySelector('#main-content')?.hasAttribute('data-task')).toBe(true);
      expect(navOf(container, 'top-nav')).toBeDefined();
    },
  );

  it.each(['/groups/55555555-5555-4555-8555-555555555555', '/groups/new', '/groups/join'])(
    'shows the "‹ Grupos" link on the group sub-page %s, and not on the groups list',
    (path) => {
      const name = `Atrás: ${es.app.topBar.parents.groups}`;
      const { unmount } = renderShellAt('/groups');
      expect(screen.queryByRole('link', { name })).toBeNull();
      unmount();

      renderShellAt(path);
      expect(screen.getByRole('link', { name }).getAttribute('href')).toBe('/es/groups');
    },
  );

  it('marks the movements destination, never the add action, on the new-movement page', () => {
    renderShellAt('/movements/new');

    for (const add of screen.getAllByRole('button', { name: es.app.nav.addMovement })) {
      expect(add.getAttribute('aria-current')).toBeNull();
    }
    for (const link of screen.getAllByRole('link', { name: es.app.nav.movements })) {
      expect(link.getAttribute('aria-current')).toBe('page');
    }
  });

  it('marks nothing outside Next.js, where there is no pathname', () => {
    renderApp(
      <ThemeProvider>
        <AuthenticatedShell
          state={{ kind: 'ready' }}
          signingOut={false}
          signOutError={undefined}
          onRetry={vi.fn()}
          onSignOut={vi.fn()}
        >
          <p />
        </AuthenticatedShell>
      </ThemeProvider>,
    );

    for (const link of screen.getAllByRole('link')) {
      expect(link.getAttribute('aria-current')).toBeNull();
    }
  });

  it('does not take a path that only shares a prefix for the destination', () => {
    expect(isActivePath('/accounts', '/accounts-archive')).toBe(false);
    expect(isActivePath('/accounts', '/accounts/new')).toBe(true);
  });

  it('tells a task page (create, edit, import…) from a list or a detail', () => {
    expect(isTaskPath('/movements/new')).toBe(true);
    expect(isTaskPath('/movements/abc/edit')).toBe(true);
    expect(isTaskPath('/cards/abc/import')).toBe(true);
    expect(isTaskPath('/movements')).toBe(false);
    expect(isTaskPath('/groups/abc')).toBe(false);
    expect(isTaskPath('/')).toBe(false);
    expect(isTaskPath(undefined)).toBe(false);
    expect(isActivePath('/', '/accounts')).toBe(false);
    expect(isActivePath('/accounts', undefined)).toBe(false);
  });
});

describe('MoreMenu (FR-07)', () => {
  function renderMore(props?: { signingOut?: boolean; signOutError?: 'network' }) {
    const onSignOut = vi.fn();
    const result = renderApp(
      <ThemeProvider>
        <MoreMenu
          signingOut={props?.signingOut ?? false}
          signOutError={props?.signOutError}
          onSignOut={onSignOut}
        />
      </ThemeProvider>,
      { locale: 'en' },
    );
    return { ...result, onSignOut };
  }

  it('lists adding, the money and groups first, then organizing, understanding, notices and settings', () => {
    renderMore();

    const main = within(screen.getByRole('main'));
    expect(main.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/en/movements/new',
      '/en/money',
      '/en/groups',
      '/en/budgets',
      '/en/goals',
      '/en/recurring',
      '/en/investments',
      '/en/reports',
      '/en/categories',
      '/en/notices',
      '/en/settings',
      '/en/settings/profile',
      '/en/settings/security',
      '/en/settings/notifications',
      '/en/settings/export',
    ]);
  });

  it('groups the destinations under money, organize, understand and account headings', () => {
    renderMore();

    const sections = [
      en.app.nav.money,
      en.app.nav.organize,
      en.app.nav.understand,
      en.app.nav.accountSection,
    ];
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
    ).toEqual(sections);
    const money = within(screen.getByRole('region', { name: en.app.nav.money }));
    expect(money.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/en/movements/new',
      '/en/money',
      '/en/groups',
    ]);
    expect(screen.queryByRole('link', { name: en.app.nav.accounts })).toBeNull();
    const account = within(screen.getByRole('region', { name: en.app.nav.accountSection }));
    expect(account.getByRole('radiogroup')).toBeDefined();
  });

  it('lists groups, categories, profile, security, the theme toggle and sign out', async () => {
    const { onSignOut } = renderMore();

    expect(screen.getByRole('link', { name: en.app.nav.groups })).toBeDefined();
    expect(screen.getByRole('heading', { name: en.app.more.title })).toBeDefined();
    expect(screen.getByRole('link', { name: en.app.nav.categories }).getAttribute('href')).toBe(
      '/en/categories',
    );
    expect(screen.getByRole('link', { name: en.app.nav.settings }).getAttribute('href')).toBe(
      '/en/settings',
    );
    expect(screen.getByRole('link', { name: en.app.nav.security }).getAttribute('href')).toBe(
      '/en/settings/security',
    );
    expect(
      screen.getByRole('link', { name: en.app.nav.notificationSettings }).getAttribute('href'),
    ).toBe('/en/settings/notifications');
    expect(
      within(screen.getByRole('radiogroup', { name: en.theme.label })).getByRole('radio', {
        name: en.theme.dark,
      }),
    ).toBeDefined();
    await userEvent.setup().click(screen.getByRole('button', { name: en.auth.signOut.label }));
    expect(onSignOut).toHaveBeenCalledOnce();
  });

  it('offers the theme only as the three-option control, with no separate "Dark mode" text', () => {
    renderMore();

    expect(screen.queryByText(/dark mode/i)).toBeNull();
    const group = within(screen.getByRole('radiogroup', { name: en.theme.label }));
    expect(group.getAllByRole('radio').map((radio) => radio.getAttribute('value'))).toEqual([
      'light',
      'dark',
      'system',
    ]);
  });

  it('disables sign out while it is in progress', () => {
    renderMore({ signingOut: true });

    expect(
      screen.getByRole('button', { name: en.auth.signOut.pending }).hasAttribute('disabled'),
    ).toBe(true);
  });

  it('shows why signing out failed', () => {
    renderMore({ signOutError: 'network' });

    expect(screen.getByRole('alert').textContent).toBe(en.errors.network);
  });

  it('renders the sign-out confirmation it is given (AC-03)', () => {
    renderApp(
      <ThemeProvider>
        <MoreMenu
          signingOut={false}
          signOutError={undefined}
          onSignOut={vi.fn()}
          signOutConfirmation={<div role="alertdialog" aria-label="confirm slot" />}
        />
      </ThemeProvider>,
    );

    expect(screen.getByRole('alertdialog', { name: 'confirm slot' })).toBeDefined();
  });
});

describe('AuthenticatedShell session states', () => {
  const idle = { signingOut: false, signOutError: undefined, onSignOut: vi.fn() };

  it('draws the frame and a skeleton while checking, and mounts no child', () => {
    const { container } = renderApp(
      <ThemeProvider>
        <AuthenticatedShell state={{ kind: 'loading' }} onRetry={vi.fn()} {...idle}>
          <p>private content</p>
        </AuthenticatedShell>
      </ThemeProvider>,
    );

    expect(navOf(container, 'bottom-nav')).toBeDefined();
    expect(navOf(container, 'top-nav')).toBeDefined();
    expect(container.querySelector('[data-slot="skeleton"]')).not.toBeNull();
    expect(screen.getByRole('status').textContent).toBe(es.app.loading);
    expect(screen.queryByText('private content')).toBeNull();
  });

  it('draws the same landmarks and skip link while checking as when ready', () => {
    const landmarks = (container: HTMLElement) => ({
      navs: Array.from(container.querySelectorAll('nav')).map((nav) =>
        nav.getAttribute('aria-label'),
      ),
      skip: container.querySelector('a[href="#main-content"]')?.textContent,
      target: container.querySelector('#main-content') !== null,
    });
    const loading = renderApp(
      <ThemeProvider>
        <AuthenticatedShell state={{ kind: 'loading' }} onRetry={vi.fn()} {...idle}>
          <p />
        </AuthenticatedShell>
      </ThemeProvider>,
    );
    const loadingFrame = landmarks(loading.container);
    loading.unmount();
    const ready = renderApp(
      <ThemeProvider>
        <AuthenticatedShell state={{ kind: 'ready' }} onRetry={vi.fn()} {...idle}>
          <p />
        </AuthenticatedShell>
      </ThemeProvider>,
    );

    expect(loadingFrame.navs).toEqual([es.app.nav.label, es.app.nav.label]);
    expect(loadingFrame.skip).toBe(es.app.skipToContent);
    expect(loadingFrame.target).toBe(true);
    expect(landmarks(ready.container)).toEqual(loadingFrame);
  });

  it('shows the error state with a working retry when the check fails', async () => {
    const onRetry = vi.fn();
    renderApp(
      <ThemeProvider>
        <AuthenticatedShell
          state={{ kind: 'failed', error: 'retryLater' }}
          onRetry={onRetry}
          {...idle}
        >
          <p>private content</p>
        </AuthenticatedShell>
      </ThemeProvider>,
    );

    expect(screen.getByRole('alert')).toBeDefined();
    expect(screen.getByText(es.errors.retryLater)).toBeDefined();
    expect(screen.queryByText('private content')).toBeNull();
    await userEvent.setup().click(screen.getByRole('button', { name: es.app.retry }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('keeps the app and shows the alert when signing out failed', () => {
    renderApp(
      <ThemeProvider>
        <AuthenticatedShell
          state={{ kind: 'ready' }}
          signingOut={false}
          signOutError="network"
          onRetry={vi.fn()}
          onSignOut={vi.fn()}
        >
          <p>private content</p>
        </AuthenticatedShell>
      </ThemeProvider>,
    );

    expect(screen.getByText('private content')).toBeDefined();
    expect(screen.getByRole('alert').textContent).toBe(es.errors.network);
  });

  it('renders the sign-out confirmation it is given once ready (AC-03)', () => {
    renderApp(
      <ThemeProvider>
        <AuthenticatedShell
          state={{ kind: 'ready' }}
          onRetry={vi.fn()}
          {...idle}
          signOutConfirmation={<div role="alertdialog" aria-label="confirm slot" />}
        >
          <p>private content</p>
        </AuthenticatedShell>
      </ThemeProvider>,
    );

    expect(screen.getByRole('alertdialog', { name: 'confirm slot' })).toBeDefined();
  });

  it('keeps the bottom bar out of the content and reserves room for it below the desk breakpoint only', () => {
    const { container } = renderApp(
      <ThemeProvider>
        <AuthenticatedShell state={{ kind: 'ready' }} onRetry={vi.fn()} {...idle}>
          <p>private content</p>
        </AuthenticatedShell>
      </ThemeProvider>,
    );

    const content = container.querySelector('#main-content');
    expect(content?.contains(navOf(container, 'bottom-nav'))).toBe(false);
    const classes = Array.from(content?.classList ?? []);
    expect(classes.some((name) => /^pb-\d+$/.test(name))).toBe(true);
    expect(classes).toContain('desk:pb-0');
  });
});

describe('skip link', () => {
  function renderReady() {
    return renderApp(
      <ThemeProvider>
        <AuthenticatedShell
          state={{ kind: 'ready' }}
          signingOut={false}
          signOutError={undefined}
          onRetry={vi.fn()}
          onSignOut={vi.fn()}
        >
          <main>
            <p>private content</p>
          </main>
        </AuthenticatedShell>
      </ThemeProvider>,
    );
  }

  it('is the first focusable element of the frame and targets the content wrapper', () => {
    const { container } = renderReady();

    const firstFocusable = container.querySelector('a[href], button, input, [tabindex]');
    expect(firstFocusable?.textContent).toBe(es.app.skipToContent);
    expect(firstFocusable?.getAttribute('href')).toBe('#main-content');
    const target = container.querySelector('#main-content');
    expect(target?.getAttribute('tabindex')).toBe('-1');
    expect(target?.contains(screen.getByText('private content'))).toBe(true);
  });

  it('is visually hidden until it takes focus', () => {
    const { container } = renderReady();

    const classes = container.querySelector('a[href="#main-content"]')?.classList;
    expect(classes?.contains('sr-only')).toBe(true);
    expect(classes?.contains('focus:not-sr-only')).toBe(true);
  });

  it('adds no second main landmark: the pages supply their own', () => {
    const { container } = renderReady();

    expect(container.querySelectorAll('main')).toHaveLength(1);
    expect(container.querySelector('#main-content')?.tagName).not.toBe('MAIN');
  });
});

describe('SignOutAlert', () => {
  it('shows the error in the current language as an alert', () => {
    renderApp(<SignOutAlert error="network" />, { locale: 'en' });

    expect(screen.getByRole('alert').textContent).toBe(en.errors.network);
  });

  it('renders nothing without an error', () => {
    const { container } = renderApp(<SignOutAlert error={undefined} />);

    expect(container.textContent).toBe('');
  });
});

describe('useSignOut', () => {
  function Probe() {
    const { signingOut, signOutError, requestSignOut } = useSignOut();
    return (
      <>
        <button
          type="button"
          onClick={() => {
            void requestSignOut();
          }}
        >
          go
        </button>
        <p data-testid="pending">{String(signingOut)}</p>
        <p data-testid="error">{signOutError ?? ''}</p>
      </>
    );
  }

  it('goes to sign-in after signing out', async () => {
    stubApi({ 'POST /auth/sign-out': { status: 204 } });
    const { router } = renderApp(<Probe />);

    await userEvent.setup().click(screen.getByRole('button', { name: 'go' }));

    await vi.waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/es/sign-in');
    });
    expect(screen.getByTestId('pending').textContent).toBe('true');
  });

  it('stays in place and exposes the error key when signing out fails', async () => {
    stubApi({ 'POST /auth/sign-out': 'network-error' });
    const { router } = renderApp(<Probe />);

    await userEvent.setup().click(screen.getByRole('button', { name: 'go' }));

    await vi.waitFor(() => {
      expect(screen.getByTestId('error').textContent).toBe('network');
    });
    expect(screen.getByTestId('pending').textContent).toBe('false');
    expect(router.replace).not.toHaveBeenCalled();
  });
});

describe('MoreContainer and the /more page', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    localStorage.clear();
  });

  it('renders the more menu from the page', () => {
    renderApp(
      <ThemeProvider>
        <MorePage />
      </ThemeProvider>,
    );

    expect(screen.getByRole('heading', { name: es.app.more.title })).toBeDefined();
    expect(screen.getByRole('button', { name: es.auth.signOut.label })).toBeDefined();
  });

  it('signs out and goes to sign-in', async () => {
    const { calls } = stubApi({ 'POST /auth/sign-out': { status: 204 } });
    const { router } = renderApp(
      <ThemeProvider>
        <MoreContainer />
      </ThemeProvider>,
    );

    await userEvent.setup().click(screen.getByRole('button', { name: es.auth.signOut.label }));

    await vi.waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/es/sign-in');
    });
    expect(withoutNotices(calls)).toEqual([{ method: 'POST', path: '/auth/sign-out', body: {} }]);
  });

  it('keeps the user in place and shows the alert when signing out fails', async () => {
    stubApi({ 'POST /auth/sign-out': 'network-error' });
    const { router } = renderApp(
      <ThemeProvider>
        <MoreContainer />
      </ThemeProvider>,
    );

    await userEvent.setup().click(screen.getByRole('button', { name: es.auth.signOut.label }));

    expect(await screen.findByText(es.errors.network)).toBeDefined();
    expect(router.replace).not.toHaveBeenCalled();
    expect(
      screen.getByRole('button', { name: es.auth.signOut.label }).hasAttribute('disabled'),
    ).toBe(false);
  });

  it('shows the same confirmation with pending changes and wipes on confirm (AC-03, AC-04)', async () => {
    writeSessionPointer({ userId: 'u1', emailVerified: true });
    const store = await openLocalStore('u1');
    await enqueueMovement(store, {
      id: '00000000-0000-4000-8000-000000000001',
      type: 'expense',
      accountId: '00000000-0000-4000-8000-000000000900',
      categoryId: '00000000-0000-4000-8000-000000000901',
      amount: '100',
      occurredAt: '2026-10-02T15:30:00.000Z',
      rate: { source: 'manual', value: '14000000' },
    });
    store.close();
    const { calls } = stubApi({ 'POST /auth/sign-out': { status: 204 } });
    const { router } = renderApp(
      <ThemeProvider>
        <MoreContainer />
      </ThemeProvider>,
      { locale: 'en' },
    );
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: en.auth.signOut.label }));

    const dialog = await screen.findByRole('alertdialog', { name: en.auth.signOut.confirmTitle });
    expect(dialog.textContent).toContain(
      '1 change has not been sent yet. If you sign out now, it will be lost.',
    );
    expect(withoutNotices(calls)).toEqual([]);

    await user.click(within(dialog).getByRole('button', { name: en.auth.signOut.confirm }));

    await waitFor(() => {
      expect(router.replace).toHaveBeenCalledWith('/en/sign-in');
    });
    expect(withoutNotices(calls)).toEqual([{ method: 'POST', path: '/auth/sign-out', body: {} }]);
    expect(readSessionPointer()).toBeNull();
    await waitFor(async () => {
      const names = (await indexedDB.databases()).map((database) => database.name);
      expect(names).not.toContain('pesly-u1');
    });
  });
});
