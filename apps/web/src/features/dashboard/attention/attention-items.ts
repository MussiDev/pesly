/** What waits on this device and needs the user, read from the local queues. */
export interface QueueAttention {
  failedMovements: number;
  failedGroupChanges: number;
  groupConflicts: number;
}

export type QueueItemKind = keyof QueueAttention;

export interface QueueItem {
  kind: QueueItemKind;
  href: string;
  count: number;
}

const QUEUE_LINKS: ReadonlyArray<{ kind: QueueItemKind; href: string }> = [
  { kind: 'failedMovements', href: '/movements' },
  { kind: 'failedGroupChanges', href: '/groups' },
  { kind: 'groupConflicts', href: '/groups' },
];

/** One item per non-zero device-queue count, each linking where it is resolved (FR-12). */
export function buildQueueItems(queue: QueueAttention): QueueItem[] {
  return QUEUE_LINKS.filter(({ kind }) => queue[kind] > 0).map(({ kind, href }) => ({
    kind,
    href,
    count: queue[kind],
  }));
}
