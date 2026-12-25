import { Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';

/**
 * The one way every list offers its "new" action: same size, same icon, and always at the end of
 * the heading it belongs to, so nobody has to look for it from one screen to the next.
 */
export function CreateLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={buttonVariants({ size: 'sm' })}>
      <Plus aria-hidden />
      {children}
    </Link>
  );
}
