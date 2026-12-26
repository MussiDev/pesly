// @vitest-environment happy-dom
import { act, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildQueueItems,
  type QueueAttention,
} from '../src/features/dashboard/attention/attention-items';
import { useQueueAttention } from '../src/features/dashboard/attention/use-queue-attention';
import { InsightCard } from '../src/features/dashboard/components/insight-card';
import { ToPayCard } from '../src/features/dashboard/components/to-pay-card';
import { dashboardView } from './support/dashboard-view';
import { renderApp, stubApi } from './support/render-app';

const readQueueCounts = vi.hoisted(() => vi.fn());
const readGroupQueueCounts = vi.hoisted(() => vi.fn());
vi.mock('../src/lib/local-store/device-copy', () => ({ readQueueCounts }));
vi.mock('../src/lib/sync/group-queue-counts', () => ({ readGroupQueueCounts }));

const NONE: QueueAttention = { failedMovements: 0, failedGroupChanges: 0, groupConflicts: 0 };

function QueueCard({ queue, locale }: { queue: QueueAttention; locale: 'es' | 'en' }) {
  const view = dashboardView();
  return (
    <ToPayCard
      locale={locale}
      currency="ARS"
      today={view.today}
      dueSoon={view.dueSoon}
      items={[]}
      queue={buildQueueItems(queue)}
    />
  );
}

beforeEach(() => {
  readQueueCounts.mockReset();
  readGroupQueueCounts.mockReset();
  readQueueCounts.mockResolvedValue({ pending: 0, failed: 0 });
  readGroupQueueCounts.mockResolvedValue({ pending: 0, failed: 0, conflict: 0 });
});

describe('buildQueueItems', () => {
  it('gives one item per non-zero count, each with where it is resolved', () => {
    expect(
      buildQueueItems({ failedMovements: 2, failedGroupChanges: 3, groupConflicts: 1 }),
    ).toEqual([
      { kind: 'failedMovements', href: '/movements', count: 2 },
      { kind: 'failedGroupChanges', href: '/groups', count: 3 },
      { kind: 'groupConflicts', href: '/groups', count: 1 },
    ]);
  });

  it('gives nothing for an empty queue', () => {
    expect(buildQueueItems(NONE)).toEqual([]);
  });
});

describe('the device queue on the home', () => {
  it('lists 2 failed movements and 1 group conflict with their links (AC-23)', () => {
    renderApp(
      <QueueCard locale="en" queue={{ ...NONE, failedMovements: 2, groupConflicts: 1 }} />,
      { locale: 'en' },
    );
    const links = screen.getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/en/movements', '/en/groups']);
    expect(links[0]?.textContent).toBe('2 movements failed to sync');
    expect(links[1]?.textContent).toBe('1 group conflict to resolve');
    for (const link of links) expect(link.className).toContain('min-h-11');
  });

  it('shows no link for an empty queue (AC-22)', () => {
    renderApp(<QueueCard locale="en" queue={NONE} />, { locale: 'en' });
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('renders in Spanish', () => {
    renderApp(<QueueCard locale="es" queue={{ ...NONE, failedGroupChanges: 3 }} />);
    expect(screen.getByRole('link').textContent).toContain('3 cambios de grupo');
  });
});

describe('useQueueAttention', () => {
  it('reads both counters and becomes ready', async () => {
    readQueueCounts.mockResolvedValue({ pending: 0, failed: 2 });
    readGroupQueueCounts.mockResolvedValue({ pending: 0, failed: 1, conflict: 4 });
    const { result } = renderHook(() => useQueueAttention());
    expect(result.current.ready).toBe(false);
    await waitFor(() => {
      expect(result.current.ready).toBe(true);
    });
    expect(result.current.queue).toEqual({
      failedMovements: 2,
      failedGroupChanges: 1,
      groupConflicts: 4,
    });
  });

  it('counts an unreadable queue as empty and is still ready', async () => {
    readQueueCounts.mockRejectedValue(new Error('idb'));
    readGroupQueueCounts.mockRejectedValue(new Error('idb'));
    const { result } = renderHook(() => useQueueAttention());
    await waitFor(() => {
      expect(result.current.ready).toBe(true);
    });
    expect(result.current.queue).toEqual(NONE);
  });

  describe('when the local read never settles', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('becomes ready with an empty queue after the timeout', async () => {
      vi.useFakeTimers();
      readQueueCounts.mockReturnValue(new Promise(() => undefined));
      readGroupQueueCounts.mockReturnValue(new Promise(() => undefined));
      const { result } = renderHook(() => useQueueAttention());
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1_900);
      });
      expect(result.current.ready).toBe(false);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(200);
      });
      expect(result.current.ready).toBe(true);
      expect(result.current.queue).toEqual(NONE);
    });
  });

  it('lists the queue items offline and sends no request (AC-24)', async () => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    readQueueCounts.mockResolvedValue({ pending: 0, failed: 2 });
    const { fetch } = stubApi({});
    function Harness() {
      const { queue } = useQueueAttention();
      return <QueueCard locale="en" queue={queue} />;
    }
    renderApp(<Harness />, { locale: 'en' });
    expect(await screen.findByText('2 movements failed to sync')).toBeDefined();
    expect(fetch).not.toHaveBeenCalled();
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
  });
});

describe('InsightCard', () => {
  it('states the share and the change above the average (AC-26)', () => {
    renderApp(
      <InsightCard locale="en" insight={{ label: 'Restaurants', share: 32, change: 40 }} />,
      { locale: 'en' },
    );
    expect(
      screen.getByText(
        'Restaurants is 32% of your spending, 40% above the average of the previous 3 months.',
      ),
    ).toBeDefined();
  });

  it('says below for a negative change', () => {
    renderApp(<InsightCard locale="en" insight={{ label: 'Food', share: 10, change: -15 }} />, {
      locale: 'en',
    });
    expect(screen.getByText(/15% below the average/)).toBeDefined();
  });

  it('says in line for a change of exactly 0', () => {
    renderApp(<InsightCard locale="en" insight={{ label: 'Food', share: 10, change: 0 }} />, {
      locale: 'en',
    });
    expect(screen.getByText(/in line with the average/)).toBeDefined();
    expect(screen.queryByText(/0% above/)).toBeNull();
  });

  it('keeps the share only for a null change (AC-27)', () => {
    renderApp(
      <InsightCard locale="en" insight={{ label: 'Restaurants', share: 32, change: null }} />,
      { locale: 'en' },
    );
    expect(screen.getByText('Restaurants is 32% of your spending this month.')).toBeDefined();
  });

  it('renders nothing for a null insight (AC-28)', () => {
    const { container } = renderApp(<InsightCard locale="en" insight={null} />, { locale: 'en' });
    expect(container.textContent).toBe('');
  });

  it('renders the Spanish sentence with both numbers', () => {
    renderApp(
      <InsightCard locale="es" insight={{ label: 'Restaurantes', share: 32, change: 40 }} />,
      { locale: 'es' },
    );
    const sentence = screen.getByText(/Restaurantes/);
    expect(sentence.textContent).toContain('32%');
    expect(sentence.textContent).toContain('40%');
  });
});
