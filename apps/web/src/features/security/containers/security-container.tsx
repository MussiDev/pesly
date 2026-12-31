'use client';

import { useState } from 'react';
import { SecuritySettingsContainer } from '@/features/two-factor/containers/security-settings-container';
import { ChangePasswordContainer } from './change-password-container';
import { DeviceSessionsContainer } from './device-sessions-container';

/** Password and two-step verification side by side, and the open sessions under them. */
export function SecurityContainer() {
  const [changes, setChanges] = useState(0);
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <ChangePasswordContainer
        onChanged={() => {
          setChanges((count) => count + 1);
        }}
      />
      <SecuritySettingsContainer />
      <div className="lg:col-span-2">
        {/* A password change ends the other sessions: the list is read again. */}
        <DeviceSessionsContainer key={changes} />
      </div>
    </div>
  );
}
