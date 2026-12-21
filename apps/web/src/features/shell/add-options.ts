import {
  ArrowDownLeft,
  ArrowLeftRight,
  CreditCard,
  DollarSign,
  ShoppingBag,
  Users,
  type LucideIcon,
} from 'lucide-react';

/** Keys of `app.addSheet.options.*` in the message catalogs. */
export type AddOptionKey = 'expense' | 'card' | 'income' | 'transfer' | 'exchange' | 'shared';

export interface AddOption {
  key: AddOptionKey;
  /** A route without the locale; fixed, never built from user input. */
  href: string;
  icon: LucideIcon;
}

/** What the add action offers, said the way people say it, most frequent first. */
export const ADD_OPTIONS: readonly AddOption[] = [
  { key: 'expense', href: '/movements/new?type=expense', icon: ShoppingBag },
  { key: 'card', href: '/cards', icon: CreditCard },
  { key: 'income', href: '/movements/new?type=income', icon: ArrowDownLeft },
  { key: 'transfer', href: '/movements/new?type=transfer', icon: ArrowLeftRight },
  { key: 'exchange', href: '/movements/new?type=exchange', icon: DollarSign },
  { key: 'shared', href: '/groups', icon: Users },
];
