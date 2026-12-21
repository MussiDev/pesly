'use client';

import { useEffect } from 'react';
import { NAVIGATE_ACK, readNavigateMessage } from '../lib/service-worker/push-handlers';

/** Served by `src/app/serwist/[path]/route.ts`. */
export const SERVICE_WORKER_URL = '/serwist/sw.js';

const assignLocation = (path: string) => {
  window.location.assign(path);
};

/**
 * Registers the service worker with the whole origin as its scope (the route sends
 * `Service-Worker-Allowed: /`). It renders nothing, runs only in a production build by default, and
 * never lets a failed registration reach the user: the app works online without a worker.
 *
 * It also answers the worker's request to open a notification's link: the page confirms and moves
 * there itself, because installed iOS apps do not let the worker navigate an open window.
 */
export function ServiceWorkerRegistrar({
  enabled = process.env.NODE_ENV === 'production',
  navigate = assignLocation,
}: {
  enabled?: boolean;
  navigate?: (path: string) => void;
}) {
  useEffect(() => {
    if (!enabled || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const container = navigator.serviceWorker;
    const onMessage = (event: MessageEvent) => {
      const path = readNavigateMessage(event.data, window.location.origin);
      if (path === null) return;
      event.ports[0]?.postMessage({ type: NAVIGATE_ACK });
      navigate(path);
    };
    const listens = typeof container.addEventListener === 'function';
    if (listens) {
      container.addEventListener('message', onMessage);
      container.startMessages();
    }
    container.register(SERVICE_WORKER_URL, { scope: '/' }).catch(() => {
      // A browser or a policy that refuses the worker only costs the offline start.
    });
    return () => {
      if (listens) container.removeEventListener('message', onMessage);
    };
  }, [enabled, navigate]);

  return null;
}
