import { UserRound } from 'lucide-react';
import { cn } from '@/lib/utils';

/** The person's initial on the lavender disc, or a silhouette while there is no name. */
export function InitialAvatar({
  name,
  className,
}: {
  name?: string | null | undefined;
  className?: string;
}) {
  const initial = name?.trim().slice(0, 1).toUpperCase();
  return (
    <span
      aria-hidden="true"
      data-slot="initial-avatar"
      className={cn(
        'flex size-10 shrink-0 items-center justify-center rounded-pill bg-hero text-hero-foreground [&>svg]:size-5',
        className,
      )}
    >
      {initial ? initial : <UserRound />}
    </span>
  );
}
