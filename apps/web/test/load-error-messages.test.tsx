// @vitest-environment happy-dom
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AccountsLoadStateView } from '../src/features/accounts/components/accounts-load-state';
import { CATALOGS, renderApp } from './support/render-app';

const { es, en } = CATALOGS;

describe('load errors (B1)', () => {
  it.each(['es', 'en'] as const)('says what failed and then what to do, once (%s)', (locale) => {
    const catalog = locale === 'es' ? es : en;
    renderApp(
      <AccountsLoadStateView state={{ kind: 'failed', error: 'unexpected' }} onRetry={() => 0} />,
      { locale },
    );
    expect(screen.getByRole('alert').textContent).toBe(
      `${catalog.ui.error.title}${catalog.ui.error.advice}${catalog.app.retry}`,
    );
    expect(catalog.ui.error.title).not.toMatch(/algo salió mal|something went wrong/i);
    expect(catalog.ui.error.advice).not.toMatch(/algo salió mal|something went wrong/i);
  });

  it.each([es, en])('does not send the person after a connection problem', (catalog) => {
    expect(catalog.ui.error.advice).not.toMatch(/conexión|conectá|connection/i);
  });

  it('keeps the specific message of a known failure', () => {
    renderApp(
      <AccountsLoadStateView state={{ kind: 'failed', error: 'network' }} onRetry={() => 0} />,
    );
    expect(screen.getByRole('alert').textContent).toContain(es.errors.network);
  });
});
