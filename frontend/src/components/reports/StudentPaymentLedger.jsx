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
import { semesterDue } from '../../utils/dues';

const received = (entry) => entry.amount_paid - entry.discount_amount;

// What is still due for the payment's semester; blank without a Dues record.
const dueCell = (p, amount) => {
  const due = p.received_to_date === null ? null : semesterDue(p);
  return due === null ? '-' : amount(due);
};

// Same order as the Fees table, then the details only this report has.
// `total` marks the columns that add up.
const COLUMNS = [
  { head: 'Semester Fee', cell: (p, amount) => (p.semester_fee ? amount(p.semester_fee) : '-') },
  { head: 'Monthly Tuition Fee', cell: (p, amount) => (p.monthly_tuition_fee ? amount(p.monthly_tuition_fee) : '-') },
  { head: 'Received Date', cell: (p) => formatDate(p.payment_date) },
  { head: 'Amount Received', cell: (p, amount) => amount(received(p)), total: received },
  { head: 'Type', cell: (p) => p.fee_type_display },
  { head: 'Method', cell: (p) => p.payment_method_display },
  { head: 'Due', cell: dueCell },
  { head: 'Semester', cell: (p) => p.semester || '-' },
  { head: 'Transaction ID', cell: (p) => p.transaction_id || '-' },
  { head: 'Discount', cell: (p, amount) => amount(p.discount_amount), total: (t) => t.discount_amount },
  { head: 'Late Fine', cell: (p, amount) => amount(p.late_fine), total: (t) => t.late_fine },
];
const HEAD = COLUMNS.map(({ head }) => head);

/** Date-by-date payments of one student, for the filters in `params`. */
const StudentPaymentLedger = ({ params, filterSummary, refreshKey }) => {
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

  const toRow = (payment, amount) => COLUMNS.map(({ cell }) => cell(payment, amount));

  const totalsRow = (amount) =>
    COLUMNS.map(({ total }, index) => {
      if (total) return amount(total(ledger.totals));
      return index === 0 ? 'Total' : '';
    });

  const fileName = () => reportFileName('student_fees', ledger.student.student_id);

  const exportPdf = () => {
    const { student, payments, totals } = ledger;
    let receivedSoFar = 0;
    downloadPdf(fileName(), {
      title: 'Student Fee Report',
      details: [
        `Student: ${student.name} (${student.student_id})`,
        `Course: ${student.course} | Intake: ${student.intake} | Semester: ${student.semester}`,
        `Filters: ${filterSummary}`,
      ],
      stats: [
        ['Amount received', `Tk ${formatAmount(received(totals))}`],
        ['Discount', `Tk ${formatAmount(totals.discount_amount)}`],
        ['Late fine', `Tk ${formatAmount(totals.late_fine)}`],
        ['Fee Records', totals.payment_count],
      ],
      sections: [
        {
          title: 'Fees by date (Tk)',
          fontSize: 7,
          head: [...HEAD, 'Received So Far'],
          body: payments.map((payment) => {
            receivedSoFar += received(payment);
            return [...toRow(payment, formatAmount), formatAmount(receivedSoFar)];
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
    toast.success('Student fee report downloaded');
  };

  const hasPayments = ledger?.payments.length > 0;

  return (
    <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h3 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
            <Receipt className="w-5 h-5 text-blue-600" />
            Student Fee Report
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
      {status === 'loading' && <p className="text-gray-500 text-center py-8">Loading fees...</p>}
      {status === 'error' && (
        <p className="text-red-600 text-center py-8">
          Could not load this student&apos;s fees. Use Refresh to try again.
        </p>
      )}
      {status === 'ready' && !hasPayments && (
        <p className="text-gray-500 text-center py-8">No fees match these filters.</p>
      )}
      {status === 'ready' && hasPayments && (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                {HEAD.map((heading) => (
                  <th key={heading} className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase">
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {ledger.payments.map((payment) => (
                <tr key={payment.id} className="hover:bg-gray-50">
                  {toRow(payment, (value) => `৳${formatAmount(value)}`).map((cell, index) => (
                    <td key={HEAD[index]} className="px-4 py-3 text-sm text-center whitespace-nowrap tabular-nums">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-gray-50 font-semibold">
              <tr>
                {totalsRow((value) => `৳${formatAmount(value)}`).map((cell, index) => (
                  <td key={HEAD[index]} className="px-4 py-3 text-sm text-center whitespace-nowrap tabular-nums">
                    {index === 0 ? `Total (${ledger.totals.payment_count})` : cell}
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
