import { useEffect, useState } from 'react';
import { CalendarCheck, FileText, Receipt } from 'lucide-react';
import api from '../../services/api';
import { downloadPdf, formatAmount, formatDate, reportFileName } from '../../utils/reportExport';
import { TUITION_MONTHS, semesterDue } from '../../utils/dues';

const studentName = (student) =>
  student.full_name ||
  `${student.user?.first_name || ''} ${student.user?.last_name || ''}`.trim() ||
  student.user?.username;

const pdfDetails = (student) => [
  `Student: ${studentName(student)} (${student.student_id})`,
  `Course: ${student.course || '-'} | Intake: ${student.intake || '-'} | Semester: ${student.semester || '-'}`,
];

// Columns are { head, cell(row, money), right }. `money` formats an amount, so
// the page can show the Taka sign, which the PDF font does not have.
const taka = (value) => `৳${formatAmount(value)}`;
const heads = (columns) => columns.map(({ head }) => head);
const pdfRows = (columns, rows) =>
  rows.map((row) => columns.map(({ cell }) => cell(row, formatAmount)));

const DUES_COLUMNS = [
  { head: 'Semester', cell: (s) => s.semester },
  { head: 'Semester Fee', right: true, cell: (s, money) => (s.semester_fee ? money(s.semester_fee) : '-') },
  { head: 'Monthly Tuition', right: true, cell: (s, money) => (s.monthly_tuition_fee ? money(s.monthly_tuition_fee) : '-') },
  { head: 'Received', right: true, cell: (s, money) => money(s.received_to_date) },
  {
    head: 'Due',
    right: true,
    cell: (s, money) => (semesterDue(s) === null ? '-' : money(semesterDue(s))),
  },
];

const PAYMENT_COLUMNS = [
  { head: 'Date', cell: (p) => formatDate(p.payment_date) },
  { head: 'Received', right: true, cell: (p, money) => money(p.received) },
  { head: 'Type', cell: (p) => p.fee_type_display },
  { head: 'Semester', cell: (p) => p.semester || '-' },
  { head: 'Method', cell: (p) => p.payment_method_display },
  { head: 'Transaction ID', cell: (p) => p.transaction_id || '-' },
  { head: 'Discount', right: true, cell: (p, money) => money(p.discount_amount) },
  { head: 'Late Fine', right: true, cell: (p, money) => money(p.late_fine) },
];

const subject = (row) => `${row.subject_code} - ${row.subject_name}`;

const SUBJECT_COLUMNS = [
  { head: 'Subject', cell: subject },
  { head: 'Semester', cell: (row) => row.semester || '-' },
  { head: 'Classes', right: true, cell: (row) => row.classes_held },
  { head: 'Present', right: true, cell: (row) => row.present },
  { head: 'Absent', right: true, cell: (row) => row.absent },
  { head: 'Attendance', right: true, cell: (row) => `${row.attendance_rate}%` },
];

const CLASS_COLUMNS = [
  { head: 'Date', cell: (row) => formatDate(row.date) },
  { head: 'Subject', cell: subject },
  { head: 'Semester', cell: (row) => row.semester || '-' },
  { head: 'Status', cell: (row) => (row.status === 'present' ? 'Present' : 'Absent') },
];

const useReport = (student, name) => {
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading' });
    api
      .get(`/accounts/students/${student.id}/${name}/`)
      .then(({ data }) => !cancelled && setState({ status: 'ready', data }))
      .catch((error) => {
        if (cancelled) return;
        console.error(`Error fetching ${name}:`, error);
        setState({ status: 'error' });
      });
    return () => {
      cancelled = true;
    };
  }, [student.id, name, attempt]);

  return { ...state, retry: () => setAttempt((count) => count + 1) };
};

const Table = ({ title, columns, rows, rowKey, cellClass }) => (
  <div>
    <h3 className="text-sm font-semibold text-gray-700 mb-2">{title}</h3>
    <div className="overflow-auto max-h-96 border border-gray-100 rounded-lg">
      <table className="min-w-full divide-y divide-gray-200 text-sm">
        <thead className="bg-gray-50 sticky top-0">
          <tr>
            {columns.map(({ head, right }) => (
              <th
                key={head}
                className={`px-3 py-2 text-xs font-medium text-gray-500 uppercase whitespace-nowrap ${right ? 'text-right' : 'text-left'}`}
              >
                {head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-200">
          {rows.map((row) => (
            <tr key={rowKey(row)}>
              {columns.map(({ head, right, cell }) => (
                <td
                  key={head}
                  className={`px-3 py-2 whitespace-nowrap ${right ? 'text-right tabular-nums' : 'text-left'} ${cellClass?.(head, row) || 'text-gray-700'}`}
                >
                  {cell(row, taka)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </div>
);

const ReportCard = ({ title, icon, report, isEmpty, emptyText, stats, onExport, children }) => (
  <section className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
      <h2 className="font-semibold text-gray-900 flex items-center gap-3">
        {icon}
        {title}
      </h2>
      {report.status === 'ready' && !isEmpty && (
        <button
          type="button"
          onClick={onExport}
          className="flex items-center gap-2 px-3 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700"
        >
          <FileText className="w-4 h-4" /> Download PDF
        </button>
      )}
    </div>

    {report.status === 'loading' && <p className="text-gray-500 text-center py-8">Loading...</p>}
    {report.status === 'error' && (
      <p className="text-red-600 text-center py-8">
        Could not load this report.{' '}
        <button type="button" onClick={report.retry} className="underline font-medium">
          Try again
        </button>
      </p>
    )}
    {report.status === 'ready' && isEmpty && (
      <p className="text-gray-500 text-center py-8">{emptyText}</p>
    )}
    {report.status === 'ready' && !isEmpty && (
      <div className="space-y-6">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {stats.map(([label, value]) => (
            <div key={label} className="bg-blue-50 rounded-lg p-3">
              <p className="text-xs text-gray-600">{label}</p>
              <p className="text-lg font-semibold text-gray-900 tabular-nums">{value}</p>
            </div>
          ))}
        </div>
        {children}
      </div>
    )}
  </section>
);

/** Dues per semester and all payments of one student. */
export const AccountsReport = ({ student }) => {
  const report = useReport(student, 'accounts_report');
  const { semesters = [], payments = [], totals = {} } = report.data || {};

  const dues = semesters.map(semesterDue).filter((due) => due !== null);
  const balance = dues.reduce((sum, due) => sum + due, 0);
  const stats = (money) => [
    ['Total paid', money(totals.received)],
    balance < 0
      ? ['Overpaid', money(-balance)]
      : ['Total due', dues.length ? money(balance) : '-'],
    ['Discount', money(totals.discount_amount)],
    ['Payments', totals.payment_count],
  ];
  const duesNote = `Due = (Semester Fee + ${TUITION_MONTHS} months of tuition) - Received. A minus means overpaid.`;

  const exportPdf = () =>
    downloadPdf(reportFileName('accounts_report', student.student_id), {
      title: 'Accounts Report',
      details: [...pdfDetails(student), ...(semesters.length ? [duesNote] : [])],
      stats: stats((value) => `Tk ${formatAmount(value)}`),
      sections: [
        { title: 'Dues by semester (Tk)', head: heads(DUES_COLUMNS), body: pdfRows(DUES_COLUMNS, semesters) },
        { title: 'Payments (Tk)', head: heads(PAYMENT_COLUMNS), body: pdfRows(PAYMENT_COLUMNS, payments) },
      ],
    });

  return (
    <ReportCard
      title="Accounts Report"
      icon={<Receipt className="w-5 h-5 text-blue-600" />}
      report={report}
      isEmpty={semesters.length === 0 && payments.length === 0}
      emptyText="No payments have been recorded yet."
      stats={stats(taka)}
      onExport={exportPdf}
    >
      {semesters.length > 0 && (
        <div>
          <Table
            title="Dues by semester"
            columns={DUES_COLUMNS}
            rows={semesters}
            rowKey={(row) => row.semester}
            cellClass={(head, row) => head === 'Due' && semesterDue(row) > 0 && 'text-red-600 font-semibold'}
          />
          <p className="text-xs text-gray-500 mt-2">{duesNote}</p>
        </div>
      )}
      {payments.length > 0 && (
        <Table title="Payments" columns={PAYMENT_COLUMNS} rows={payments} rowKey={(row) => row.id} />
      )}
    </ReportCard>
  );
};

/** Attendance of one student: overall, by subject and class by class. */
export const AttendanceReport = ({ student }) => {
  const report = useReport(student, 'attendance_report');
  const { totals = {}, subjects = [], records = [] } = report.data || {};

  const stats = [
    ['Classes held', totals.classes_held],
    ['Present', totals.present],
    ['Absent', totals.absent],
    ['Attendance', `${totals.attendance_rate}%`],
  ];

  const exportPdf = () =>
    downloadPdf(reportFileName('attendance_report', student.student_id), {
      title: 'Attendance Report',
      details: pdfDetails(student),
      stats,
      sections: [
        { title: 'Attendance by subject', head: heads(SUBJECT_COLUMNS), body: pdfRows(SUBJECT_COLUMNS, subjects) },
        { title: 'Class by class', head: heads(CLASS_COLUMNS), body: pdfRows(CLASS_COLUMNS, records) },
      ],
    });

  return (
    <ReportCard
      title="Attendance Report"
      icon={<CalendarCheck className="w-5 h-5 text-blue-600" />}
      report={report}
      isEmpty={records.length === 0}
      emptyText="No attendance has been recorded yet."
      stats={stats}
      onExport={exportPdf}
    >
      <Table
        title="Attendance by subject"
        columns={SUBJECT_COLUMNS}
        rows={subjects}
        rowKey={(row) => `${row.semester}|${row.subject_code}|${row.subject_name}`}
      />
      <Table
        title="Class by class"
        columns={CLASS_COLUMNS}
        rows={records}
        rowKey={(row) => row.id}
        cellClass={(head, row) =>
          head === 'Status' && (row.status === 'present' ? 'text-green-700 font-medium' : 'text-red-600 font-medium')
        }
      />
    </ReportCard>
  );
};
