import { MemberAvatar } from './member-avatar';

/** The group's name with its colour and, below, who is in it; it sits on the lavender card. */
export function GroupHeading({
  id,
  name,
  members,
}: {
  id: string;
  name: string;
  /** Names as shown, the caller's included. */
  members: readonly string[];
}) {
  return (
    <header data-slot="page-header" className="flex min-w-0 items-center gap-3">
      <MemberAvatar id={id} name={name} size="lg" />
      <div className="grid grid-cols-1 min-w-0 gap-0.5">
        <h1 className="text-title break-words">{name}</h1>
        <p className="truncate text-small text-hero-muted">{members.join(', ')}</p>
      </div>
    </header>
  );
}
