// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Amount, SoftDecimals } from '../src/components/ui/amount';
import { MoneyText } from '../src/components/ui/money-text';

afterEach(cleanup);

describe('MoneyText', () => {
  it('renders a single text node, so the amount is still found as one string', () => {
    const { container } = render(<MoneyText text={'US$ 5'} />);
    expect([...container.childNodes].every((node) => node.nodeType === Node.TEXT_NODE)).toBe(true);
    expect(container.textContent).toBe('US$ 5');
  });
});

describe('SoftDecimals', () => {
  it('raises the cents and keeps the whole figure as text', () => {
    const { container } = render(
      <Amount value={123456n} currency="ARS" locale="es" softDecimals />,
    );
    expect(container.textContent.replace(/\s/g, ' ')).toBe('$ 1.234,56');
    expect(container.querySelector('.align-super')?.textContent).toBe('56');
  });

  it('error: leaves a text without cents untouched', () => {
    const { container } = render(<SoftDecimals text="$ 1.234" />);
    expect(container.querySelector('.align-super')).toBeNull();
    expect(container.textContent).toBe('$ 1.234');
  });
});
