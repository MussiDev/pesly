// The only file of the data-export module that imports other modules' tables; every one is read-only.
export { users } from '../../../identity/infrastructure/db/schema';
export { accounts } from '../../../accounts/infrastructure/db/schema';
export { categories } from '../../../categories/infrastructure/db/schema';
export { movements, movementTags, tags } from '../../../movements/infrastructure/db/schema';
export {
  creditCardStatements,
  creditCards,
  installmentPurchases,
  installments,
} from '../../../credit-cards/infrastructure/db/schema';
export {
  groups,
  groupCategories,
  groupExpenseShares,
  groupExpenses,
  groupMembers,
} from '../../../groups/infrastructure/db/schema';
export { goalEntries, goals } from '../../../goals/infrastructure/db/schema';
export { recurringPayments } from '../../../recurring/infrastructure/db/schema';
export {
  budgetVersionCategories,
  budgetVersions,
  budgets,
} from '../../../budgets/infrastructure/db/schema';
