'use client';
import { useTranslations } from 'next-intl';
import { useState, useEffect, useRef, type ReactNode } from 'react';
/** Load supplemental data when its card is visible, leaving primary content usable offline. */
export function Remote<T>({
  load,
  children,
}: {
  load: () => Promise<T | null>;
  children: (data: T) => ReactNode;
}) {
  const [state, setState] = useState<{ source: typeof load; value: T | null }>();
  const [attempt, retry] = useState(0);
  const target = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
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
        <button
          onClick={() => {
            setVisible(true);
          }}
          className="min-h-11 text-small text-primary"
        >
          {t('fynix.load')}
        </button>
      </div>
    );
  if (state?.source !== load)
    return (
      <p role="status" className="text-small">
        {t('app.loading')}
      </p>
    );
  if (state.value === null)
    return (
      <div className="grid gap-2 text-small">
        <span>{t('fynix.failed')}</span>
        <button
          className="min-h-11 rounded-lg bg-accent"
          onClick={() => {
            setState(undefined);
            retry((n) => n + 1);
          }}
        >
          {t('app.retry')}
        </button>
      </div>
    );
  return children(state.value);
}
