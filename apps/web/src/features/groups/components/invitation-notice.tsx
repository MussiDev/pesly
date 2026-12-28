'use client';

import { Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { clearPendingInvitation, readPendingInvitation } from '../pending-invitation';

/** On the account screens: the visitor opened an invitation and it is still waiting. */
export function InvitationNotice() {
  const t = useTranslations('auth.invitation');
  // Read after mount: the server does not know what this device holds.
  const [waiting, setWaiting] = useState(false);

  useEffect(() => {
    setWaiting(readPendingInvitation() !== null);
  }, []);

  if (!waiting) return null;
  return (
    <Alert role="status">
      <Users aria-hidden />
      <AlertTitle>{t('title')}</AlertTitle>
      <AlertDescription>
        <p>{t('description')}</p>
        <Button
          variant="outline"
          className="mt-2"
          onClick={() => {
            clearPendingInvitation();
            setWaiting(false);
          }}
        >
          {t('decline')}
        </Button>
      </AlertDescription>
    </Alert>
  );
}
