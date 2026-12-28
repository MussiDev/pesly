import { CREATABLE_MOVEMENT_TYPES } from '@pesly/shared';

/**
 * Where the account form goes after saving: back to the movement that sent the person here (`for`),
 * else the accounts. Only a known movement type is read, never a path from the address.
 */
export function readAfterCreatePath(): string {
  const wanted = new URL(window.location.href).searchParams.get('for');
  const type = CREATABLE_MOVEMENT_TYPES.find((item) => item === wanted);
  return type === undefined ? '/accounts' : `/movements/new?type=${type}`;
}
