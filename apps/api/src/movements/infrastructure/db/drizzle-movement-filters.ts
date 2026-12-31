import { matchingCategoryIds } from './search-categories';
import { and, eq, gte, lt, ne, or, sql, type SQL } from 'drizzle-orm';
import type { MovementFilters } from '../../domain/movement';
import type { AccessScope } from '../../../shared/access';
import { scopedTo } from '../../../shared/access/infrastructure/drizzle-access-scope';
import { categories } from './foreign-relations';
import { movementCardStatements, movements } from './schema';
import { movementTags, tags } from './tags-schema';

/**
 * The conditions of one list statement: the owner scope plus every present filter, all ANDed.
 * The subqueries on `categories`, `movement_tags` and `tags` apply the scope on their own owner
 * column, so a foreign id or tag name matches nothing. Every value is a bound parameter.
 */
export function movementConditions(scope: AccessScope, filters: MovementFilters): SQL {
  const conditions: SQL[] = [scopedTo(scope, { owner: movements.ownerId })];
  if (filters.q !== undefined) {
    // Literal substrings: search text is never a LIKE pattern.
    conditions.push(sql`(strpos(lower(${movements.note}),lower(${filters.q})) > 0 or
      ${movements.categoryId} in (${matchingCategoryIds(scope, filters.q)}))`);
  }
  if (filters.accountId !== undefined) {
    // A transfer or exchange INTO the account belongs to its history as much as one out of it.
    conditions.push(
      or(
        eq(movements.accountId, filters.accountId),
        eq(movements.destinationAccountId, filters.accountId),
      ) ?? sql`false`,
    );
  }
  // The type goes first: only adjustments are then looked up, not every row of the history.
  const refund =
    filters.refundsAsSpending === true
      ? sql`(${movements.type} = 'adjustment' and exists (
          select 1 from ${movementCardStatements}
          where ${movementCardStatements.movementId} = ${movements.id}
            and ${movementCardStatements.ownerId} = ${movements.ownerId}
            and ${movementCardStatements.kind} = 'refund'
        ))`
      : undefined;
  if (filters.type !== undefined) {
    const ofType = eq(movements.type, filters.type);
    conditions.push(filters.type === 'expense' ? (or(ofType, refund) ?? ofType) : ofType);
  }
  if (filters.hideAdjustments === true) {
    const shown = ne(movements.type, 'adjustment');
    conditions.push(or(shown, refund) ?? shown);
  }
  if (filters.occurredFrom !== undefined) {
    conditions.push(gte(movements.occurredAt, filters.occurredFrom));
  }
  if (filters.occurredBefore !== undefined) {
    conditions.push(lt(movements.occurredAt, filters.occurredBefore));
  }
  if (filters.categoryId !== undefined) {
    // Categories have one level, so the parent and its direct children are the whole set.
    conditions.push(sql`${movements.categoryId} in (
      select ${categories.id} from ${categories}
      where ${scopedTo(scope, { owner: categories.ownerId })}
        and (${categories.id} = ${filters.categoryId} or ${categories.parentId} = ${filters.categoryId})
    )`);
  }
  if (filters.tag !== undefined) {
    conditions.push(sql`${movements.id} in (
      select ${movementTags.movementId} from ${movementTags}
      where ${scopedTo(scope, { owner: movementTags.ownerId })}
        and ${movementTags.tagId} in (
          select ${tags.id} from ${tags}
          where ${scopedTo(scope, { owner: tags.ownerId })}
            and lower(${tags.name}) = lower(${filters.tag})
        )
    )`);
  }
  return and(...conditions) ?? conditions[0] ?? sql`true`;
}
