'use client';
import { useTranslations } from 'next-intl';
import { useState, useEffect, useRef, type ReactNode } from 'react';
import { Button } from './button';
import { Skeleton } from './skeleton';
/** Load supplemental data when its card is visible, leaving primary content usable offline. */
export function Remote<T>({
  load,
  eager = false,
  children,
}: {
  load: () => Promise<T | null>;
  /** The person just asked for it: it loads at once, wherever it is on the page. */
  eager?: boolean;
  children: (data: T) => ReactNode;
}) {
  const [state, setState] = useState<{ source: typeof load; value: T | null }>();
  const [attempt, retry] = useState(0);
  const target = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(eager);
  useEffect(() => {
    if (!target.current || visible || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setVisible(true);
    });
    observer.observe(target.current);
    return () => {
      observer.disconnect();
    };
  }, [visible]);
  const t = useTranslations();
  useEffect(() => {
    if (!visible) return;
    let active = true;
    void load()
      .catch(() => null)
      .then((value) => {
        if (active) setState({ source: load, value });
      });
    return () => {
      active = false;
    };
  }, [load, attempt, visible]);
  if (!visible)
    return (
      <div ref={target} className="grid min-h-16 place-items-center">
        {/* Not a Tab stop: focusing it scrolls it into view, which loads the data and removes the
            button, and the focus would be lost with it. */}
        <Button
          variant="ghost"
          tabIndex={-1}
          onClick={() => {
            setVisible(true);
          }}
        >
          {t('fynix.load')}
        </Button>
      </div>
    );
  if (state?.source !== load)
    return (
      <div role="status">
        <span className="sr-only">{t('app.loading')}</span>
        <Skeleton className="h-24 w-full rounded-xl" />
      </div>
    );
  if (state.value === null)
    return (
      <div role="alert" className="grid justify-items-start gap-2 text-small">
        <span>{t('fynix.failed')}</span>
        <Button
          variant="secondary"
          onClick={() => {
            setState(undefined);
            retry((n) => n + 1);
          }}
        >
          {t('app.retry')}
        </Button>
      </div>
    );
  return children(state.value);
}
