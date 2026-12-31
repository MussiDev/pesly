import type { ReactNode } from 'react';
import { InvitationNotice } from '@/features/groups/components/invitation-notice';
import { PublicHeader } from '@/features/landing/components/public-header';

/** Public authentication screens: one centered form over the lavender waves, mobile first. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-scene">
      <PublicHeader />
      <main className="m-auto flex w-full max-w-md flex-col gap-5 px-4 pt-2 pb-10">
        <InvitationNotice />
        {children}
      </main>
    </div>
  );
}
