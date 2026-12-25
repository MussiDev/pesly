import { ChevronRight, type LucideIcon } from 'lucide-react';
import { ListRow } from '@/components/ui/list-row';
import { Link } from '@/i18n/navigation';

export interface GroupLinkItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

/** Other screens of a group, as rows with an icon and their name. */
export function GroupLinks({ items }: { items: readonly GroupLinkItem[] }) {
  return (
    <ul className="divide-y divide-border/70 rounded-card bg-card px-4">
      {items.map(({ href, label, icon: Icon }) => (
        <li key={href}>
          <Link
            href={href}
            className="block rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ListRow
              interactive
              leading={<Icon aria-hidden className="size-5 text-primary" />}
              title={label}
              trailing={<ChevronRight aria-hidden className="size-4 text-muted-foreground" />}
            />
          </Link>
        </li>
      ))}
    </ul>
  );
}
