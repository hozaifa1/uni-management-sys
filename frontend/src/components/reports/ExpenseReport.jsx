import { useMemo } from 'react';
import { Download, FileText, Tag, Wallet } from 'lucide-react';
import toast from 'react-hot-toast';
import TrendCard, { BarList } from './TrendCard';
import { downloadCsv, formatAmount, reportFileName } from '../../utils/reportExport';
import { CHART_COLORS, compareBars } from '../../utils/trends';
import {
  COLUMNS, HEAD, categoryTotals, descriptionOf, downloadExpensePdf, expenseCategory, expenseTrends, sumOf, toRow,
} from '../../utils/expenses';

/** Every expense that matches the filters. `status` is loading, ready or error. */
const ExpenseReport = ({ expenses, status, filterSummary, unit, onUnitChange }) => {
  const total = useMemo(() => sumOf(expenses), [expenses]);

  const categories = useMemo(() => categoryTotals(expenses), [expenses]);
  const trends = useMemo(() => expenseTrends(expenses, unit, '৳'), [expenses, unit]);
  const categoryChart = useMemo(
    () => compareBars(expenses, expenseCategory, { amountOf: (e) => e.amount, color: CHART_COLORS.orange }),
    [expenses]
  );

  const exportCsv = () => {
    downloadCsv(
      reportFileName('expenses_report'),
      HEAD,
      expenses.map((e, index) => toRow(e, index, Number(e.amount || 0)))
    );
    toast.success('Expenses Report downloaded');
  };

  if (status !== 'ready') {
    return (
      <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
        {status === 'error' ? (
          <p className="text-red-600 text-center py-8">Could not load the expenses. Use Refresh to try again.</p>
        ) : (
          <p className="text-gray-500 text-center py-8">Loading expenses...</p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <TrendCard
        title="Spending by Date"
        subtitle={filterSummary}
        charts={trends}
        unit={unit}
        onUnitChange={onUnitChange}
        emptyText="No expenses match these filters."
      />

      {expenses.length > 0 && (
        <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
          <h3 className="text-lg font-semibold text-gray-800 mb-4">Expense Summary</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 bg-red-50 rounded-lg">
              <p className="text-sm text-red-600 mb-1">Total Spent</p>
              <p className="text-2xl font-bold text-red-800">৳{formatAmount(total)}</p>
            </div>
            <div className="p-4 bg-purple-50 rounded-lg">
              <p className="text-sm text-purple-600 mb-1">Expenses</p>
              <p className="text-2xl font-bold text-purple-800">{formatAmount(expenses.length)}</p>
            </div>
            <div className="p-4 bg-orange-50 rounded-lg">
              <p className="text-sm text-orange-600 mb-1">Categories</p>
              <p className="text-2xl font-bold text-orange-800">{categories.length}</p>
            </div>
          </div>
        </div>
      )}

      {expenses.length > 0 && (
        <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
          <h3 className="text-lg font-semibold text-gray-800 flex items-center gap-2 mb-4">
            <Tag className="w-5 h-5 text-orange-600" />
            Spent by Category
          </h3>
          <BarList chart={categoryChart} />
        </div>
      )}

      {expenses.length > 0 && (
        <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
                <Wallet className="w-5 h-5 text-red-600" />
                Expenses
              </h3>
              <p className="text-sm text-gray-600 mt-1">
                {filterSummary} · {expenses.length} {expenses.length === 1 ? 'expense' : 'expenses'}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => downloadExpensePdf(expenses, filterSummary, unit)}
                className="flex items-center gap-2 px-3 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700"
              >
                <FileText className="w-4 h-4" /> PDF
              </button>
              <button
                onClick={exportCsv}
                className="flex items-center gap-2 px-3 py-2 text-sm border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50"
              >
                <Download className="w-4 h-4" /> CSV
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  {COLUMNS.map(({ head, left }) => (
                    <th
                      key={head}
                      className={`px-4 py-3 text-xs font-medium text-gray-500 uppercase ${left ? 'text-left' : 'text-center'}`}
                    >
                      {head}
                    </th>
                  ))}
                  <th className="px-4 py-3 text-xs font-medium text-gray-500 uppercase text-right">Amount</th>
                  <th className="px-4 py-3 text-xs font-medium text-gray-500 uppercase text-left">Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {expenses.map((expense, rowIndex) => (
                  <tr key={expense.id} className="hover:bg-gray-50">
                    {COLUMNS.map(({ head, cell, left }) => (
                      <td
                        key={head}
                        className={`px-4 py-3 text-sm whitespace-nowrap tabular-nums ${left ? 'text-left' : 'text-center'}`}
                      >
                        {cell(expense, rowIndex)}
                      </td>
                    ))}
                    <td className="px-4 py-3 text-sm text-right font-medium whitespace-nowrap tabular-nums">
                      ৳{formatAmount(expense.amount)}
                    </td>
                    <td className="px-4 py-3 text-sm text-left min-w-[12rem] break-words">{descriptionOf(expense)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-gray-50 font-semibold">
                <tr>
                  <td colSpan={COLUMNS.length} className="px-4 py-3 text-sm text-left">Total</td>
                  <td className="px-4 py-3 text-sm text-right whitespace-nowrap tabular-nums">৳{formatAmount(total)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default ExpenseReport;
