import { useEffect, useState } from 'react';
import { Download, FileText, Receipt } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import {
  downloadCsv,
  downloadPdf,
  formatAmount,
  formatDate,
  reportFileName,
} from '../../utils/reportExport';
import { compareBars, moneyTrends } from '../../utils/trends';

const HEAD = ['Date', 'Payment Type', 'Semester', 'Method', 'Transaction ID', 'Paid', 'Discount', 'Late Fine'];

/** Date-by-date payments of one student, for the filters in `params`. */
const StudentPaymentLedger = ({ params, filterSummary, refreshKey, unit }) => {
  const [ledger, setLedger] = useState(null);
  const [status, setStatus] = useState('idle');

  useEffect(() => {
    if (!params.student) {
      setLedger(null);
      setStatus('idle');
      return undefined;
    }
    let cancelled = false;
    setStatus('loading');
    api
      .get('/reports/payments/student_ledger/', { params })
      .then(({ data }) => {
        if (cancelled) return;
        setLedger(data);
        setStatus('ready');
      })
      .catch((error) => {
        if (cancelled) return;
        console.error('Error fetching student payments:', error);
        setLedger(null);
        setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [params, refreshKey]);

  const toRow = (payment, amount) => [
    formatDate(payment.payment_date),
    payment.fee_type_display,
    payment.semester || '-',
    payment.payment_method_display,
    payment.transaction_id || '-',
    amount(payment.amount_paid),
    amount(payment.discount_amount),
    amount(payment.late_fine),
  ];

  const totalsRow = (amount) => [
    'Total', '', '', '', '',
    amount(ledger.totals.amount_paid),
    amount(ledger.totals.discount_amount),
    amount(ledger.totals.late_fine),
  ];

  const fileName = () => reportFileName('student_payments', ledger.student.student_id);

  const exportPdf = () => {
    const { student, payments, totals } = ledger;
    let paid = 0;
    downloadPdf(fileName(), {
      title: 'Student Payment Report',
      details: [
        `Student: ${student.name} (${student.student_id})`,
        `Course: ${student.course} | Intake: ${student.intake} | Semester: ${student.semester}`,
        `Filters: ${filterSummary}`,
      ],
      stats: [
        ['Total paid', `Tk ${formatAmount(totals.amount_paid)}`],
        ['Discount', `Tk ${formatAmount(totals.discount_amount)}`],
        ['Late fine', `Tk ${formatAmount(totals.late_fine)}`],
        ['Payments', totals.payment_count],
      ],
      sections: [
        ...moneyTrends(
          payments.map((payment) => ({ date: payment.payment_date, amount: payment.amount_paid })),
          unit,
          { field: 'amount', amountTitle: 'Paid by date (Tk)', totalTitle: 'Total paid so far (Tk)' }
        ),
        {
          title: 'Paid by payment type',
          chart: compareBars(payments, (payment) => payment.fee_type_display, {
            amountOf: (payment) => payment.amount_paid,
          }),
        },
        {
          title: 'Payments by date (Tk)',
          head: [...HEAD, 'Paid So Far'],
          body: payments.map((payment) => {
            paid += payment.amount_paid;
            return [...toRow(payment, formatAmount), formatAmount(paid)];
          }),
          foot: [...totalsRow(formatAmount), ''],
        },
      ],
    });
  };

  const exportCsv = () => {
    downloadCsv(fileName(), HEAD, [
      ...ledger.payments.map((payment) => toRow(payment, Number)),
      totalsRow(Number),
    ]);
    toast.success('Student payment report downloaded');
  };

  const hasPayments = ledger?.payments.length > 0;

  return (
    <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h3 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
            <Receipt className="w-5 h-5 text-blue-600" />
            Student Payment Report
          </h3>
          {status === 'ready' && (
            <p className="text-sm text-gray-600 mt-1">
              {ledger.student.name} ({ledger.student.student_id}) · {filterSummary}
            </p>
          )}
        </div>
        {status === 'ready' && hasPayments && (
          <div className="flex gap-2">
            <button
              onClick={exportPdf}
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
        )}
      </div>

      {status === 'idle' && (
        <p className="text-gray-500 text-center py-8">
          Select a student above to see what they paid, date by date.
        </p>
      )}
      {status === 'loading' && <p className="text-gray-500 text-center py-8">Loading payments...</p>}
      {status === 'error' && (
        <p className="text-red-600 text-center py-8">
          Could not load this student&apos;s payments. Use Refresh to try again.
        </p>
      )}
      {status === 'ready' && !hasPayments && (
        <p className="text-gray-500 text-center py-8">No payments match these filters.</p>
      )}
      {status === 'ready' && hasPayments && (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                {HEAD.map((heading, index) => (
                  <th
                    key={heading}
                    className={`px-4 py-3 text-xs font-medium text-gray-500 uppercase ${index > 4 ? 'text-right' : 'text-left'}`}
                  >
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {ledger.payments.map((payment) => (
                <tr key={payment.id} className="hover:bg-gray-50">
                  {toRow(payment, (value) => `৳${formatAmount(value)}`).map((cell, index) => (
                    <td
                      key={HEAD[index]}
                      className={`px-4 py-3 text-sm whitespace-nowrap ${index > 4 ? 'text-right tabular-nums' : ''}`}
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-gray-50 font-semibold">
              <tr>
                <td className="px-4 py-3 text-sm" colSpan={5}>
                  Total ({ledger.totals.payment_count} payments)
                </td>
                {totalsRow((value) => `৳${formatAmount(value)}`).slice(5).map((cell, index) => (
                  <td key={HEAD[index + 5]} className="px-4 py-3 text-sm text-right tabular-nums whitespace-nowrap">
                    {cell}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
};

export default StudentPaymentLedger;
