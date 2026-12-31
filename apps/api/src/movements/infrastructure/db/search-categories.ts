import { DEFAULT_CATEGORIES } from '@pesly/shared';
import { inArray, or, sql } from 'drizzle-orm';
import type { AccessScope } from '../../../shared/access';
import { scopedTo } from '../../../shared/access/infrastructure/drizzle-access-scope';
import { categories } from './foreign-relations';

export function matchingCategoryIds(scope: AccessScope, q: string) {
  const keys = DEFAULT_CATEGORIES.filter(({ names }) =>
    Object.values(names).some((name) => name.toLowerCase().includes(q.toLowerCase())),
  ).map(({ key }) => key);
  return sql`select ${categories.id} from ${categories} where ${scopedTo(scope, { owner: categories.ownerId })}
 and (${or(inArray(categories.defaultKey, keys), sql`strpos(lower(${categories.name}),lower(${q})) > 0`)})`;
}
