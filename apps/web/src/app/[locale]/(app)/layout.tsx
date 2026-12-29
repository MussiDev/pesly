import type { ReactNode } from 'react';
import { EntryGate } from '@/features/landing/containers/entry-gate';

export default function AppLayout({ children }: { children: ReactNode }) {
  return <EntryGate>{children}</EntryGate>;
}
