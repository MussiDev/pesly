'use client';

import type { StatementResponse } from '@pesly/shared';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { ApiFailure } from '@/lib/api-client';
import { useApiClient } from '@/lib/api-client-provider';
import {
  RestartCardPanel,
  WHOLE_CARD,
  type RestartPreview,
} from '../components/restart-card-panel';

/** The restart of a card: closed until asked for, then a month to start from and its preview. */
export function RestartCardContainer({
  cardId,
  statements,
  onRestarted,
  onFailure,
}: {
  cardId: string;
  /** Newest first. */
  statements: readonly StatementResponse[];
  onRestarted: () => void;
  onFailure: (failure: ApiFailure) => void;
}) {
  const api = useApiClient();
  const t = useTranslations('creditCards.restart');
  const [from, setFrom] = useState<string | undefined>();
  const [preview, setPreview] = useState<RestartPreview>({ kind: 'loading' });
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (from === undefined) return;
    let active = true;
    void api.getCardContents(cardId, from === WHOLE_CARD ? undefined : from).then((result) => {
      if (!active) return;
      setPreview(result.ok ? { kind: 'ready', contents: result.data } : { kind: 'failed' });
    });
    return () => {
      active = false;
    };
  }, [api, cardId, from]);

  function choose(next: string | undefined) {
    setPreview({ kind: 'loading' });
    setFrom(next);
  }

  if (from === undefined) {
    // The last closed statement is the one a person usually has the file of.
    const latest = statements.find((statement) => statement.status === 'closed') ?? statements[0];
    return (
      <div className="grid gap-2">
        <p className="text-small text-muted-foreground">{t('hint')}</p>
        <div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              choose(latest?.period ?? WHOLE_CARD);
            }}
          >
            {t('title')}
          </Button>
        </div>
      </div>
    );
  }

  async function restart(chosen: string) {
    setPending(true);
    const result = await api.restartCard(cardId, chosen === WHOLE_CARD ? undefined : chosen);
    setPending(false);
    if (result.ok) {
      choose(undefined);
      onRestarted();
    } else onFailure(result);
  }

  return (
    <RestartCardPanel
      statements={statements}
      from={from}
      preview={preview}
      pending={pending}
      onFrom={choose}
      onConfirm={() => {
        void restart(from);
      }}
      onCancel={() => {
        choose(undefined);
      }}
    />
  );
}
