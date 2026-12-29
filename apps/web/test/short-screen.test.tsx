// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FormActions } from '../src/components/ui/form';
import { PageHeader } from '../src/components/ui/page-header';

afterEach(cleanup);

describe('a phone held sideways (M6)', () => {
  it('lets the form actions flow with the page instead of covering the fields', () => {
    render(<FormActions data-testid="actions" />);
    const classes = screen.getByTestId('actions').className.split(' ');
    expect(classes).toContain('max-desk:in-data-task:short:static');
    // Held upright they stay docked.
    expect(classes).toContain('max-desk:in-data-task:sticky');
  });

  it('shrinks the screen title', () => {
    render(<PageHeader title="New movement" />);
    const classes = screen.getByRole('heading').className.split(' ');
    expect(classes).toContain('short:text-heading');
    expect(classes).toContain('text-title');
  });
});
