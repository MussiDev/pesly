// @vitest-environment happy-dom
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ColumnChart } from '../src/components/ui/column-chart';
import { DataTable, type DataColumn } from '../src/components/ui/data-table';
import { DonutChart } from '../src/components/ui/donut-chart';
import { InitialAvatar } from '../src/components/ui/initial-avatar';
import { Panel, PanelLink } from '../src/components/ui/panel';
import { ProgressRing } from '../src/components/ui/progress-ring';
import { FactList, StatTile, StatTiles } from '../src/components/ui/stat-tile';
import { Switch } from '../src/components/ui/switch';
import { formatCompact, percentOf, scaleTop } from '../src/lib/chart-scale';
import { formatRingPercent, OTHER_KEY, ringShares } from '../src/lib/ring-shares';
import { signedPercent } from '../src/lib/signed-percent';
import { renderApp } from './support/render-app';

describe('chart scale', () => {
  it.each([
    [0n, 100n],
    [-5n, 100n],
    [100n, 100n],
    [101n, 200n],
    [3_400_000n, 5_000_000n],
    [7_000_000n, 10_000_000n],
  ])('puts %s under a round top of %s', (value, top) => {
    expect(scaleTop(value)).toBe(top);
  });

  it('gives a share as a CSS percentage without floats', () => {
    expect(percentOf(1n, 3n)).toBe('33.33%');
    expect(percentOf(-1n, 200n)).toBe('-0.50%');
    expect(percentOf(5n, 0n)).toBe('0%');
  });

  it('shortens an axis figure in the language of the page', () => {
    expect(formatCompact(250_000_000n, 'en')).toBe('2.5M');
    expect(formatCompact(250_000_000n, 'es')).toMatch(/2,5\sM/);
  });
});

describe('ring shares', () => {
  const part = (key: string, amount: bigint) => ({ key, label: key, amount });

  it('orders the parts, folds the smallest ones and adds up to 100', () => {
    const shares = ringShares(
      [
        part('a', 10n),
        part('b', 40n),
        part('c', 20n),
        part('d', 15n),
        part('e', 8n),
        part('f', 7n),
      ],
      'Others',
    );
    expect(shares.map(({ key }) => key)).toEqual(['b', 'c', 'd', 'a', OTHER_KEY]);
    expect(shares.at(-1)).toMatchObject({ label: 'Others', amount: 15n });
    expect(shares.reduce((sum, share) => sum + share.basisPoints, 0)).toBe(10_000);
  });

  it('error: leaves refunds and nothing at all out of the ring', () => {
    expect(ringShares([part('a', -10n), part('b', 0n)], 'Others')).toEqual([]);
    expect(ringShares([], 'Others')).toEqual([]);
  });

  it('keeps a sliver for a part under one percent and says so', () => {
    const shares = ringShares([part('a', 100_000n), part('b', 1n)], 'Others');
    expect(shares[1]?.basisPoints).toBe(25);
    expect(formatRingPercent(25, 'en')).toBe('<1%');
    expect(formatRingPercent(3500n, 'en')).toBe('35%');
  });
});

describe('signed percent', () => {
  it.each([
    [12n, 100n, '+12%'],
    [-4n, 100n, '-4%'],
    [0n, 100n, '0%'],
    [5n, 0n, '—'],
  ])('%s of %s is %s', (change, base, text) => {
    expect(signedPercent(change, base)).toBe(text);
  });
});

describe('ColumnChart', () => {
  const columns = [
    { key: 'a', label: '1', up: 100n, down: 50n, description: 'Day 1: 1 in, 0.50 out' },
    { key: 'b', label: '2', up: 0n, down: 0n, description: 'Day 2: nothing' },
  ];

  it('says every column in words and draws both halves over one scale', () => {
    const { container } = renderApp(
      <ColumnChart
        label="Flow"
        columns={columns}
        formatTick={(value) => value.toString()}
        legend={{ up: 'In', down: 'Out' }}
      />,
    );
    const chart = within(screen.getByRole('figure', { name: 'Flow' }));
    expect(chart.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      expect.stringContaining('Day 1: 1 in, 0.50 out'),
      expect.stringContaining('Day 2: nothing'),
    ]);
    expect(chart.getByText('In')).toBeDefined();
    expect([...container.querySelectorAll('[data-tick]')].map((tick) => tick.textContent)).toEqual([
      '100',
      '50',
      '0',
      '-50',
    ]);
    const up = container.querySelector<HTMLElement>('[data-bar="up"]');
    expect(up?.style.height).toBe('66.66%');
  });

  it('draws one series with no lower half', () => {
    const { container } = renderApp(
      <ColumnChart
        label="Spent"
        columns={[{ key: 'a', label: '1', up: 0n, description: 'nothing', highlighted: true }]}
        formatTick={() => ''}
      />,
    );
    expect(container.querySelector('[data-bar="down"]')).toBeNull();
  });
});

describe('DataTable', () => {
  interface Row {
    id: string;
    name: string;
    amount: string;
  }
  const columns: DataColumn<Row>[] = [
    { key: 'name', header: 'Name', cell: (row) => row.name, phone: 'title' },
    { key: 'amount', header: 'Amount', cell: (row) => row.amount, align: 'end', phone: 'value' },
  ];

  it('is one table with its headers, its rows and its totals at every width', () => {
    renderApp(
      <DataTable
        label="Expenses"
        columns={columns}
        rows={[
          { id: '1', name: 'Rent', amount: '$ 10' },
          { id: '2', name: 'Food', amount: '$ 5' },
        ]}
        rowKey={(row) => row.id}
        rowProps={(row) => ({ id: `row-${row.id}` })}
        footer={{ label: 'Total', cells: { amount: '$ 15' } }}
      />,
    );
    const table = within(screen.getByRole('table', { name: 'Expenses' }));
    expect(table.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      'Name',
      'Amount',
    ]);
    expect(table.getAllByRole('row').map((row) => row.textContent)).toEqual([
      'NameAmount',
      'Rent$ 10',
      'Food$ 5',
      'Total$ 15',
    ]);
    expect(document.getElementById('row-2')?.textContent).toBe('Food$ 5');
  });
});

describe('Switch', () => {
  it('reports the opposite of what it shows', async () => {
    const onChange = vi.fn();
    function Example() {
      const [on, setOn] = useState(false);
      return (
        <Switch
          checked={on}
          aria-label="Reminder"
          onChange={(next) => {
            onChange(next);
            setOn(next);
          }}
        />
      );
    }
    renderApp(<Example />);
    const control = screen.getByRole('switch', { name: 'Reminder' });
    expect(control.getAttribute('aria-checked')).toBe('false');
    await userEvent.click(control);
    expect(onChange).toHaveBeenLastCalledWith(true);
    expect(control.getAttribute('aria-checked')).toBe('true');
  });

  it('error: does nothing while disabled', async () => {
    const onChange = vi.fn();
    renderApp(<Switch checked disabled aria-label="Reminder" onChange={onChange} />);
    await userEvent.click(screen.getByRole('switch'));
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('modules', () => {
  it('names a panel by its title and links to the whole list', () => {
    renderApp(
      <Panel
        title="Recent"
        description="The last five"
        actions={<PanelLink href="/x">All</PanelLink>}
      >
        <p>content</p>
      </Panel>,
    );
    const panel = within(screen.getByRole('region', { name: 'Recent' }));
    expect(panel.getByRole('link', { name: 'All' }).getAttribute('href')).toBe('/es/x');
    expect(panel.getByText('The last five')).toBeDefined();
  });

  it('pairs every figure with its name', () => {
    renderApp(
      <>
        <StatTiles label="Summary">
          <StatTile label="Spent" values={['$ 1', 'US$ 2']} hint="this month" highlighted />
        </StatTiles>
        <FactList facts={[{ label: 'Due', value: '10/12' }]} />
      </>,
    );
    expect(screen.getAllByRole('term').map((term) => term.textContent)).toEqual(['Spent', 'Due']);
    expect(screen.getAllByRole('definition').map((value) => value.textContent)).toEqual([
      '$ 1',
      'US$ 2',
      'this month',
      '10/12',
    ]);
  });

  it('lists the parts of a ring with their amount and where they go', () => {
    renderApp(
      <DonutChart
        label="By category"
        segments={[
          { key: 'a', label: 'Food', basisPoints: 6000, amount: '$ 6', href: '/categories/a' },
          { key: 'b', label: 'Rent', basisPoints: 4000 },
        ]}
        formatPercent={(value) => `${String(value)} bp`}
      />,
    );
    expect(screen.getByRole('link', { name: /Food/ }).textContent).toBe('Food$ 66000 bp');
    expect(screen.getByText('Rent').closest('a')).toBeNull();
  });

  it('never draws progress past the full ring', () => {
    const { container } = renderApp(<ProgressRing percent={130}>130%</ProgressRing>);
    expect(container.textContent).toBe('130%');
    const dash = container.querySelector('.stroke-chart-1')?.getAttribute('stroke-dasharray');
    const [filled, whole] = dash?.split(' ') ?? [];
    expect(filled).toBe(whole);
  });

  it('shows the first letter of a name, and a figure when there is none', () => {
    const { container, rerender } = renderApp(<InitialAvatar name="ana" />);
    expect(container.textContent).toContain('A');
    rerender(<InitialAvatar name={undefined} />);
    expect(container.querySelector('svg')).not.toBeNull();
  });
});
