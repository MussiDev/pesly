// @vitest-environment happy-dom
import { render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ServiceWorkerRegistrar } from '../src/components/service-worker-registrar';

const original = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');

function setServiceWorker(value: unknown): void {
  Object.defineProperty(navigator, 'serviceWorker', { value, configurable: true });
}

afterEach(() => {
  if (original) Object.defineProperty(navigator, 'serviceWorker', original);
  else Reflect.deleteProperty(navigator, 'serviceWorker');
});

describe('ServiceWorkerRegistrar', () => {
  it('registers the worker with the whole origin as its scope when enabled (FR-04)', async () => {
    const register = vi.fn(() => Promise.resolve({}));
    setServiceWorker({ register });

    render(<ServiceWorkerRegistrar enabled />);

    await waitFor(() => {
      expect(register).toHaveBeenCalledTimes(1);
    });
    expect(register).toHaveBeenCalledWith('/serwist/sw.js', { scope: '/' });
  });

  it('registers nothing when it is disabled, as in development (FR-04)', () => {
    const register = vi.fn(() => Promise.resolve({}));
    setServiceWorker({ register });

    render(<ServiceWorkerRegistrar enabled={false} />);

    expect(register).not.toHaveBeenCalled();
  });

  it('leaves the app working and throws nothing when the registration fails with an error (FR-04)', async () => {
    const register = vi.fn(() => Promise.reject(new Error('SecurityError')));
    setServiceWorker({ register });
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);

    const view = render(
      <>
        <ServiceWorkerRegistrar enabled />
        <p>the app</p>
      </>,
    );
    await waitFor(() => {
      expect(register).toHaveBeenCalledTimes(1);
    });
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(view.getByText('the app')).toBeDefined();
    expect(unhandled).not.toHaveBeenCalled();
    process.off('unhandledRejection', unhandled);
  });

  it('does nothing in a browser without service workers (FR-04)', () => {
    Reflect.deleteProperty(navigator, 'serviceWorker');

    expect(() => render(<ServiceWorkerRegistrar enabled />)).not.toThrow();
  });

  it('confirms and navigates when the worker asks to open a notification link', async () => {
    const target = new EventTarget();
    const startMessages = vi.fn();
    setServiceWorker({
      register: vi.fn(() => Promise.resolve({})),
      addEventListener: target.addEventListener.bind(target),
      removeEventListener: target.removeEventListener.bind(target),
      startMessages,
    });
    const navigate = vi.fn();
    const channel = new MessageChannel();
    const ack = new Promise((resolve) => {
      channel.port1.onmessage = (event) => {
        resolve(event.data);
      };
    });

    const view = render(<ServiceWorkerRegistrar enabled navigate={navigate} />);
    expect(startMessages).toHaveBeenCalledTimes(1);

    target.dispatchEvent(new MessageEvent('message', { data: { type: 'other' } }));
    target.dispatchEvent(
      new MessageEvent('message', {
        data: { type: 'pesly:navigate', url: 'https://evil.example/x' },
      }),
    );
    expect(navigate).not.toHaveBeenCalled();

    target.dispatchEvent(
      new MessageEvent('message', {
        data: { type: 'pesly:navigate', url: '/es/groups/g/expenses?expense=e' },
        ports: [channel.port2],
      }),
    );

    expect(navigate).toHaveBeenCalledWith('/es/groups/g/expenses?expense=e');
    await expect(ack).resolves.toEqual({ type: 'pesly:navigate-ack' });
    channel.port1.close();

    view.unmount();
    target.dispatchEvent(
      new MessageEvent('message', { data: { type: 'pesly:navigate', url: '/es' } }),
    );
    expect(navigate).toHaveBeenCalledTimes(1);
  });
});
