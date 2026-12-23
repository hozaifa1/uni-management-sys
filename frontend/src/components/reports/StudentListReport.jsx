import { useEffect, useMemo, useState } from 'react';
import { Download, FileText, Users } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import ExportReportButton from './ExportReportButton';
import { downloadCsv, downloadPdf, formatDate, reportFileName } from '../../utils/reportExport';

// The first import used this date where the admission sheet had none.
const UNKNOWN_DATE = '2020-01-01';

// The hyphen also stops Excel from dropping the leading zero in the CSV.
const formatPhone = (value) => {
  const text = String(value || '').trim();
  const digits = text.replace(/\D/g, '');
  return /^01\d{9}$/.test(digits) ? `${digits.slice(0, 5)}-${digits.slice(5)}` : text || '-';
};

const rollOf = (student) => student.roll_number || student.user?.username || '';
const nameOf = (student) =>
  student.full_name || `${student.user?.first_name || ''} ${student.user?.last_name || ''}`.trim();

const COLUMNS = [
  { head: 'SL', cell: (s, index) => index + 1 },
  { head: 'Roll', cell: (s) => rollOf(s) || '-' },
  { head: 'Student Name', cell: (s) => nameOf(s) || '-', left: true },
  { head: 'Registration No.', cell: (s) => s.registration_number || '-' },
  { head: 'Course', cell: (s) => s.course },
  { head: 'Intake', cell: (s) => s.intake || '-' },
  { head: 'Semester', cell: (s) => s.semester || '-' },
  { head: 'Session', cell: (s) => s.session || '-' },
  { head: 'Phone', cell: (s) => formatPhone(s.phone) },
  { head: "Father's Phone", cell: (s) => formatPhone(s.father_phone) },
  {
    head: 'Admission Date',
    cell: (s) => formatDate(s.admission_date === UNKNOWN_DATE ? null : s.admission_date),
  },
  { head: 'Status', cell: (s) => (s.user?.is_active === false ? 'Inactive' : 'Active') },
];
const HEAD = COLUMNS.map(({ head }) => head);

const compareStudents = (a, b) =>
  a.course.localeCompare(b.course) ||
  (a.intake || '').localeCompare(b.intake || '', undefined, { numeric: true }) ||
  rollOf(a).localeCompare(rollOf(b), undefined, { numeric: true });

/** Every student that matches the filters. `status` is loading, ready or error. */
const StudentListReport = ({ students, status, filterSummary, refreshKey, exportSlot }) => {
  const [admissionPhones, setAdmissionPhones] = useState({});

  // Imported students have their own number only on the admission record.
  useEffect(() => {
    let cancelled = false;
    api
      .get('/payments/admissions/', { params: { page_size: 10000 } })
      .then(({ data }) => {
        if (cancelled) return;
        const records = data.results || data || [];
        setAdmissionPhones(Object.fromEntries(records.map((r) => [r.student, r.contact_number])));
      })
      .catch((error) => {
        // Teachers may not open admission records; they get the list without these numbers.
        if (!cancelled && error.response?.status !== 403) {
          console.error('Error fetching admission records:', error);
          toast.error('Some phone numbers could not be loaded');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  const rows = useMemo(
    () =>
      students
        .map((s) => ({ ...s, phone: s.user?.phone_number || admissionPhones[s.id] }))
        .sort(compareStudents),
    [students, admissionPhones]
  );
  const active = rows.filter((s) => s.user?.is_active !== false).length;
  const toRow = (student, index) => COLUMNS.map(({ cell }) => cell(student, index));

  const exportPdf = () =>
    downloadPdf(reportFileName('student_list'), {
      title: 'Student List',
      details: [`Filters: ${filterSummary}`],
      stats: [
        ['Students', rows.length],
        ['Active', active],
        ['Inactive', rows.length - active],
      ],
      sections: [{ title: 'Students', fontSize: 6.5, head: HEAD, body: rows.map(toRow) }],
    });

  const exportCsv = () => {
    downloadCsv(reportFileName('student_list'), HEAD, rows.map(toRow));
    toast.success('Student List downloaded');
  };

  return (
    <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
      {status === 'ready' && rows.length > 0 && <ExportReportButton onClick={exportPdf} slot={exportSlot} />}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h3 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
            <Users className="w-5 h-5 text-orange-600" />
            Student List
          </h3>
          {status === 'ready' && (
            <p className="text-sm text-gray-600 mt-1">
              {filterSummary} · {rows.length} {rows.length === 1 ? 'student' : 'students'}
              {rows.length > active && ` (${active} active, ${rows.length - active} inactive)`}
            </p>
          )}
        </div>
        {status === 'ready' && rows.length > 0 && (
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

      {status === 'loading' && <p className="text-gray-500 text-center py-8">Loading students...</p>}
      {status === 'error' && (
        <p className="text-red-600 text-center py-8">Could not load the students. Use Refresh to try again.</p>
      )}
      {status === 'ready' && rows.length === 0 && (
        <p className="text-gray-500 text-center py-8">No students match these filters.</p>
      )}
      {status === 'ready' && rows.length > 0 && (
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
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {rows.map((student, rowIndex) => (
                <tr key={student.id} className="hover:bg-gray-50">
                  {COLUMNS.map(({ head, cell, left }) => (
                    <td
                      key={head}
                      className={`px-4 py-3 text-sm whitespace-nowrap tabular-nums ${left ? 'text-left' : 'text-center'}`}
                    >
                      {cell(student, rowIndex)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default StudentListReport;
