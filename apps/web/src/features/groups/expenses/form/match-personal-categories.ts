import type { CategoryLanguage, CategoryResponse, GroupCategoryResponse } from '@pesly/shared';
import { categoryLabel } from '@/features/categories/category-display';
import { groupCategoryLabel } from '../../components/group-categories-list';

const folded = (label: string) => label.trim().toLocaleLowerCase();

/**
 * The person's own category for each group category, by the group category's id: the same default
 * of the shared catalog, else one with the same name. A group category with no match is left out.
 */
export function matchPersonalCategories(
  groupCategories: readonly GroupCategoryResponse[],
  personal: readonly CategoryResponse[],
  language: CategoryLanguage,
): ReadonlyMap<string, string> {
  const matches = new Map<string, string>();
  for (const category of groupCategories) {
    const match =
      personal.find((own) => own.key !== null && own.key === category.defaultKey) ??
      personal.find(
        (own) =>
          folded(categoryLabel(own, language)) === folded(groupCategoryLabel(category, language)),
      );
    if (match !== undefined) matches.set(category.id, match.id);
  }
  return matches;
}
