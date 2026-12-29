import { CREATABLE_MOVEMENT_TYPES } from '@pesly/shared';

/**
 * Where the account form goes after saving: back to the movement or recurring payment that sent the
 * person here (`for`), else the accounts. Only known values are read, never a path from the address.
 */
export function readAfterCreatePath(): string {
  const wanted = new URL(window.location.href).searchParams.get('for');
  if (wanted === 'recurring') return '/recurring/new';
  const type = CREATABLE_MOVEMENT_TYPES.find((item) => item === wanted);
  return type === undefined ? '/accounts' : `/movements/new?type=${type}`;
}
