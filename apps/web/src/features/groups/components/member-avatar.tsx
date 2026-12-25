import { CATEGORY_COLORS } from '@pesly/shared';
import { CATEGORY_COLOR_CLASSES } from '@/features/categories/components/category-visual';
import { cn } from '@/lib/utils';

const SIZES = {
  sm: 'size-7 text-caption',
  md: 'size-10 text-small',
  lg: 'size-12 text-body',
} as const;

/** The first letters of the first two words, by code point so an emoji is never cut in half. */
function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => String.fromCodePoint(word.codePointAt(0) ?? 32).trim())
    .join('')
    .toUpperCase();
}

/** The same id always takes the same colour, on every screen; the name beside it says who it is. */
function colorClassOf(id: string): string {
  let sum = 0;
  for (const char of id) sum = (sum * 31 + (char.codePointAt(0) ?? 0)) % 9973;
  const color = CATEGORY_COLORS[sum % CATEGORY_COLORS.length] ?? 'slate';
  return CATEGORY_COLOR_CLASSES[color];
}

/** A person or a group as its initials on a colour; decorative, the text next to it names them. */
export function MemberAvatar({
  id,
  name,
  size = 'md',
  className,
}: {
  id: string;
  name: string;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  return (
    // The card behind the tint keeps overlapped circles opaque.
    <span
      aria-hidden="true"
      data-slot="member-avatar"
      className={cn('inline-flex shrink-0 overflow-hidden rounded-pill bg-card', className)}
    >
      {/* Drawn from an attribute, so the letters never join the text of the row. */}
      <span
        data-initials={initialsOf(name)}
        className={cn(
          'flex items-center justify-center font-semibold before:content-[attr(data-initials)]',
          SIZES[size],
          colorClassOf(id),
        )}
      />
    </span>
  );
}

const STACK_LIMIT = 4;

/** Several people as overlapped avatars; the ones that do not fit are only in the text beside it. */
export function MemberAvatarStack({
  members,
}: {
  members: readonly { id: string; name: string }[];
}) {
  return (
    <span aria-hidden="true" className="flex shrink-0 -space-x-2">
      {members.slice(0, STACK_LIMIT).map((member) => (
        <MemberAvatar
          key={member.id}
          id={member.id}
          name={member.name}
          size="sm"
          className="ring-2 ring-card"
        />
      ))}
    </span>
  );
}
