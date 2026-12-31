// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, it, vi } from 'vitest';
import es from '../messages/es.json';
import { Remote } from '../src/components/ui/remote';

afterEach(cleanup);

it('keeps the load button out of the Tab order, because it disappears once it is in view', async () => {
  render(
    <NextIntlClientProvider locale="es" timeZone="UTC" messages={es}>
      <a href="#before">before</a>
      <Remote load={vi.fn().mockResolvedValue('data')}>{(data: string) => <p>{data}</p>}</Remote>
      <a href="#after">after</a>
    </NextIntlClientProvider>,
  );
  const user = userEvent.setup();

  await user.tab();
  expect(document.activeElement).toBe(screen.getByText('before'));
  await user.tab();
  expect(document.activeElement).toBe(screen.getByText('after'));

  // A pointer still works where the browser cannot tell what is in view.
  await user.click(screen.getByRole('button', { name: es.fynix.load }));
  expect(await screen.findByText('data')).toBeTruthy();
});
