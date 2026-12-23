// Older expenses carry a type instead of a category.
export const expenseCategory = (expense) => expense.category_name || expense.expense_type || 'Not set';

export const expensePayee = (expense) => (expense.paid_to || '').trim();
