// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import es from '../messages/es.json';
import { WhenField } from '../src/features/movements/components/when-field';
import { formatWallClock } from '../src/lib/wall-clock';

afterEach(cleanup);

function field(error?: string, onChange?: (value: string) => void) {
  render(
    <NextIntlClientProvider locale="es" timeZone="UTC" messages={es}>
      <WhenField
        label="Fecha"
        name="day"
        type="date"
        defaultValue="2026-12-26"
        error={error}
        {...(onChange ? { onChange } : {})}
      />
    </NextIntlClientProvider>,
  );
}

const row = () => screen.getByRole('button', { name: /Fecha/ });

describe('WhenField', () => {
  it('says the date folded and shows the edited one', async () => {
    const onChange = vi.fn();
    field(undefined, onChange);

    expect(row().getAttribute('aria-expanded')).toBe('false');
    expect(row().textContent).toContain('26 dic 2026');

    await userEvent.click(row());
    expect(row().getAttribute('aria-expanded')).toBe('true');
    fireEvent.change(screen.getByLabelText('Fecha'), { target: { value: '2026-12-01' } });
    expect(row().textContent).toContain('1 dic 2026');
    expect(onChange).toHaveBeenCalledWith('2026-12-01');
  });

  it('opens by itself when the date has an error (sad path)', () => {
    field('movements.errors.dateInvalid');

    expect(row().getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByLabelText('Fecha').getAttribute('aria-invalid')).toBe('true');
  });
});

describe('formatWallClock', () => {
  it('reads a date with a time, a date alone, and gives back what is not a date', () => {
    expect(formatWallClock('2026-12-26T18:05', 'es')).toContain('18:05');
    expect(formatWallClock('2026-12-26', 'es')).toBe('26 dic 2026');
    expect(formatWallClock('', 'es')).toBe('');
  });
});
