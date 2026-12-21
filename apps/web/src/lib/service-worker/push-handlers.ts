import { pushPayloadSchema } from '@pesly/shared';

/** The slice of a window client the handlers use; `navigate` is missing in some browsers. */
export interface WindowClientLike {
  url: string;
  focus(): Promise<unknown>;
  navigate?(url: string): Promise<unknown>;
  postMessage?(message: unknown, transfer: Transferable[]): void;
}

/** Sent to an open window so the page itself moves to the notification's link. */
export const NAVIGATE_MESSAGE = 'pesly:navigate';
export const NAVIGATE_ACK = 'pesly:navigate-ack';

export interface NavigateMessage {
  type: typeof NAVIGATE_MESSAGE;
  url: string;
}

/** How long the worker waits for the page to confirm before it tries another way. */
export const NAVIGATE_ACK_TIMEOUT_MS = 3000;

/**
 * Asks the window to navigate and resolves true once the page confirms. Standalone iOS apps do not
 * let the worker navigate a window, so the page doing it is the only path that works there.
 */
export function requestClientNavigation(
  client: WindowClientLike,
  url: string,
  timeoutMs: number = NAVIGATE_ACK_TIMEOUT_MS,
): Promise<boolean> {
  if (!client.postMessage) return Promise.resolve(false);
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => {
      channel.port1.close();
      resolve(false);
    }, timeoutMs);
    channel.port1.onmessage = (event: MessageEvent) => {
      if ((event.data as { type?: unknown } | null)?.type !== NAVIGATE_ACK) return;
      clearTimeout(timer);
      channel.port1.close();
      resolve(true);
    };
    const message: NavigateMessage = { type: NAVIGATE_MESSAGE, url };
    try {
      // Called on the client: a detached postMessage of a real WindowClient throws.
      client.postMessage?.(message, [channel.port2]);
    } catch {
      clearTimeout(timer);
      channel.port1.close();
      resolve(false);
    }
  });
}

export interface NotificationLike {
  close(): void;
  data?: unknown;
}

export interface WorkerDeps {
  showNotification(
    title: string,
    options: { body?: string; tag?: string; data: { url: string } },
  ): Promise<void>;
  /** Window clients only, including the ones the worker does not control yet. */
  matchAll(): Promise<readonly WindowClientLike[]>;
  openWindow(url: string): Promise<unknown>;
  /** Resolves true when the page confirmed it navigates itself. */
  requestNavigation?(client: WindowClientLike, path: string): Promise<boolean>;
  origin: string;
}

const GENERIC_TITLE = 'Pesly';

/** The browser requires a visible notification for every push, so a bad payload still shows one. */
export async function handlePush(text: string | null | undefined, deps: WorkerDeps): Promise<void> {
  const payload = parsePayload(text);
  if (payload === null) {
    await deps.showNotification(GENERIC_TITLE, { data: { url: '/' } });
    return;
  }
  await deps.showNotification(payload.title, {
    body: payload.body,
    tag: payload.noticeId,
    data: { url: payload.url },
  });
}

function parsePayload(text: string | null | undefined) {
  if (typeof text !== 'string' || text === '') return null;
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  const parsed = pushPayloadSchema.safeParse(json);
  return parsed.success ? parsed.data : null;
}

/** Path and query of a same-origin link; anything else is the app root. */
export function resolveTarget(url: unknown, origin: string): string {
  if (typeof url !== 'string' || !url.startsWith('/') || url.startsWith('//')) return '/';
  if (url.includes('\\')) return '/';
  let resolved: URL;
  try {
    resolved = new URL(url, origin);
  } catch {
    return '/';
  }
  if (resolved.origin !== new URL(origin).origin) return '/';
  return `${resolved.pathname}${resolved.search}`;
}

function readLink(data: unknown): unknown {
  if (typeof data !== 'object' || data === null) return undefined;
  return (data as { url?: unknown }).url;
}

function isOwnWindow(client: WindowClientLike, origin: string): boolean {
  try {
    return new URL(client.url).origin === origin;
  } catch {
    return false;
  }
}

export async function handleNotificationClick(
  notification: NotificationLike,
  deps: WorkerDeps,
): Promise<void> {
  notification.close();
  const path = resolveTarget(readLink(notification.data), deps.origin);
  const target = new URL(path, deps.origin).href;
  const client = (await deps.matchAll()).find((candidate) => isOwnWindow(candidate, deps.origin));
  if (client) {
    await client.focus();
    const confirmed = deps.requestNavigation
      ? await deps.requestNavigation(client, path)
      : await requestClientNavigation(client, path);
    if (confirmed) return;
    if (client.navigate) {
      try {
        await client.navigate(target);
        return;
      } catch {
        // The window cannot be navigated (some browsers refuse it); a new one opens instead.
      }
    }
  }
  await deps.openWindow(target);
}

/** The same-origin path a navigate message from the worker asks for, or null for anything else. */
export function readNavigateMessage(data: unknown, origin: string): string | null {
  if (typeof data !== 'object' || data === null) return null;
  const message = data as { type?: unknown; url?: unknown };
  if (message.type !== NAVIGATE_MESSAGE || typeof message.url !== 'string') return null;
  const path = resolveTarget(message.url, origin);
  return path === '/' && message.url !== '/' ? null : path;
}
