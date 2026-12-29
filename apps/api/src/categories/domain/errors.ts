import { AppError } from '@pesly/shared';

/** A sibling (same owner, kind and parent) already answers to this name, in either language. */
export class CategoryNameTaken extends AppError {
  constructor() {
    super('CATEGORY_NAME_TAKEN');
  }
}

/** The category has movements or installment purchases, so it can only be archived. */
export class CategoryInUse extends AppError {
  constructor() {
    super('CATEGORY_IN_USE');
  }
}

/** A recurring payment files under the category, so it must be moved or deleted first. */
export class CategoryUsedByRecurring extends AppError {
  constructor() {
    super('CATEGORY_USED_BY_RECURRING');
  }
}

/** A budget covers the category in some month, so it can only be archived. */
export class CategoryUsedByBudget extends AppError {
  constructor() {
    super('CATEGORY_USED_BY_BUDGET');
  }
}

/** The category still has subcategories. */
export class CategoryHasSubcategories extends AppError {
  constructor() {
    super('CATEGORY_HAS_SUBCATEGORIES');
  }
}

/** The chosen parent is itself a subcategory. */
export class CategoryNestingTooDeep extends AppError {
  constructor() {
    super('CATEGORY_NESTING_TOO_DEEP');
  }
}

/** The chosen parent has another kind than the new category. */
export class CategoryParentKindMismatch extends AppError {
  constructor() {
    super('CATEGORY_PARENT_KIND_MISMATCH');
  }
}
