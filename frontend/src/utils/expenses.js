import { downloadPdf, formatAmount, formatDate, reportFileName } from './reportExport';
import { CHART_COLORS, groupByDate, moneyTrends, percent } from './trends';

// Older expenses carry a type instead of a category.
export const expenseCategory = (expense) => expense.category_name || expense.expense_type || 'Not set';

export const expensePayee = (expense) => (expense.paid_to || '').trim();

export const COLUMNS = [
  { head: 'SL', cell: (e, index) => index + 1 },
  { head: 'Date', cell: (e) => formatDate(e.expense_date) },
  { head: 'Category', cell: expenseCategory, left: true },
  { head: 'Paid To', cell: (e) => expensePayee(e) || '-', left: true },
  { head: 'Period', cell: (e) => e.period_label || '-' },
];
// Amount comes before the long description, so it stays in view on small screens.
export const HEAD = [...COLUMNS.map(({ head }) => head), 'Amount', 'Description'];
export const descriptionOf = (expense) => expense.description?.trim() || '-';
export const toRow = (expense, index, amount) => [
  ...COLUMNS.map(({ cell }) => cell(expense, index)),
  amount,
  descriptionOf(expense),
];

export const sumOf = (rows) => rows.reduce((sum, row) => sum + Number(row.amount || 0), 0);

export const expenseTrends = (expenses, unit, currency) =>
  moneyTrends(
    expenses.map((e) => ({ date: e.expense_date, amount: e.amount })),
    unit,
    {
      field: 'amount',
      amountTitle: `Spent by date (${currency})`,
      totalTitle: `Total spent so far (${currency})`,
      color: CHART_COLORS.orange,
    }
  );

/** Count and amount per category, largest first. */
export const categoryTotals = (expenses) => {
  const groups = new Map();
  expenses.forEach((e) => {
    const name = expenseCategory(e);
    const group = groups.get(name) || { name, count: 0, amount: 0 };
    group.count += 1;
    group.amount += Number(e.amount || 0);
    groups.set(name, group);
  });
  return [...groups.values()].sort((a, b) => b.amount - a.amount);
};

export const downloadExpensePdf = (expenses, filterSummary, unit) => {
  const total = sumOf(expenses);
  const categories = categoryTotals(expenses);
  const months = groupByDate(
    expenses.map((e) => ({ date: e.expense_date, amount: e.amount, count: 1 })),
    ['amount', 'count'],
    'month',
    { fill: false }
  );
  return downloadPdf(reportFileName('expenses_report'), {
    title: 'Expenses Report',
    details: [`Filters: ${filterSummary}`],
    stats: [
      ['Total spent', `Tk ${formatAmount(total)}`],
      ['Expenses', formatAmount(expenses.length)],
      ['Categories', categories.length],
    ],
    sections: [
      ...expenseTrends(expenses, unit, 'Tk'),
      {
        title: 'Spent by category (Tk)',
        head: ['Category', 'Expenses', 'Amount', 'Share'],
        body: categories.map((c) => [c.name, c.count, formatAmount(c.amount), `${percent(c.amount, total) ?? 0}%`]),
        foot: ['Total', expenses.length, formatAmount(total), ''],
      },
      {
        title: 'Spent by month (Tk)',
        head: ['Month', 'Expenses', 'Amount'],
        body: months.map((m) => [m.label, m.count, formatAmount(m.amount)]),
        foot: ['Total', expenses.length, formatAmount(total)],
      },
      {
        title: 'Expenses (Tk)',
        head: HEAD,
        body: expenses.map((e, index) => toRow(e, index, formatAmount(e.amount))),
        foot: ['Total', '', '', '', '', formatAmount(total), ''],
        columnStyles: { 1: { cellWidth: 21 }, 5: { cellWidth: 20 }, 6: { cellWidth: 50 } },
      },
    ],
  });
};
