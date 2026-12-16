import { Fragment, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Download, FileText } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { downloadCsv, downloadPdf, formatDate, reportFileName } from '../../utils/reportExport';
import { attendanceTrends, CHART_COLORS } from '../../utils/trends';
import TrendCard from './TrendCard';

const rate = (row) => `${row.attendance_rate}%`;
const subject = (row) => `${row.subject_code} - ${row.subject_name}`;
const statusLabel = (row) => (row.status === 'present' ? 'Present' : 'Absent');

const COUNT_COLUMNS = [
  ['Classes Held', (row) => row.classes_held],
  ['Present', (row) => row.present],
  ['Absent', (row) => row.absent],
  ['Attendance', rate],
];

// Each view is one table: its columns are [heading, value(row)].
const VIEWS = {
  classes: {
    label: 'Classes',
    title: 'Class history',
    columns: [
      ['Date', (row) => formatDate(row.date)],
      ['Course', (row) => row.course],
      ['Intake', (row) => row.intake],
      ['Semester', (row) => row.semester],
      ['Subject', subject],
      ['Students', (row) => row.total_students],
      ['Present', (row) => row.present],
      ['Absent', (row) => row.absent],
      ['Attendance', rate],
    ],
  },
  students: {
    label: 'Students',
    title: 'Attendance by student',
    columns: [
      ['Student ID', (row) => row.student_id],
      ['Name', (row) => row.student_name],
      ['Course', (row) => row.course],
      ['Intake', (row) => row.intake],
      ...COUNT_COLUMNS,
    ],
  },
  courses: {
    label: 'Courses',
    title: 'Attendance by course',
    columns: [['Course', (row) => row.course], ...COUNT_COLUMNS],
  },
  intakes: {
    label: 'Intakes',
    title: 'Attendance by intake',
    columns: [
      ['Course', (row) => row.course],
      ['Intake', (row) => row.intake],
      ...COUNT_COLUMNS,
    ],
  },
  semesters: {
    label: 'Semesters',
    title: 'Attendance by semester',
    columns: [
      ['Course', (row) => row.course],
      ['Intake', (row) => row.intake],
      ['Semester', (row) => row.semester],
      ...COUNT_COLUMNS,
    ],
  },
  subjects: {
    label: 'Subjects',
    title: 'Attendance by subject',
    columns: [['Subject', subject], ...COUNT_COLUMNS],
  },
  history: {
    label: 'History',
    title: 'Student attendance history',
    columns: [
      ['Date', (row) => formatDate(row.date)],
      ['Course', (row) => row.course],
      ['Semester', (row) => row.semester],
      ['Subject', subject],
      ['Status', statusLabel],
    ],
  },
};

const ALL_VIEWS = ['classes', 'students', 'courses', 'intakes', 'semesters', 'subjects'];
const STUDENT_VIEWS = ['history', 'semesters', 'subjects'];

const ROSTER_COLUMNS = [
  ['Student ID', (row) => row.student_id],
  ['Name', (row) => row.student_name],
  ['Status', statusLabel],
];

const heads = (columns) => columns.map(([heading]) => heading);
const cells = (columns, rows) => rows.map((row) => columns.map(([, value]) => value(row)));

/** Attendance rates as bars, with the groups that need attention first. */
const rateBars = (rows, labelOf, title) => ({
  title,
  chart: {
    type: 'bars',
    color: CHART_COLORS.blue,
    max: 100,
    rows: [...rows]
      .sort((a, b) => a.attendance_rate - b.attendance_rate)
      .slice(0, 12)
      .map((row) => ({
        label: labelOf(row),
        value: row.attendance_rate,
        text: `${row.attendance_rate}% of ${row.present + row.absent}`,
      })),
  },
});

const classKey = (row) =>
  [row.date, row.course, row.intake, row.semester, row.subject_id].join('|');

const fetchRecords = async (params) => {
  const { data } = await api.get('/reports/attendance/records/', { params });
  if (data.truncated) {
    toast.error('Too many records. Only the latest are included, so narrow the filters.');
  }
  return data.records;
};

const DataTable = ({ columns, rows, renderRow }) => (
  <div className="overflow-x-auto">
    <table className="min-w-full divide-y divide-gray-200">
      <thead className="bg-gray-50">
        <tr>
          {heads(columns).map((heading) => (
            <th key={heading} className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
              {heading}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-gray-200">{rows.map(renderRow)}</tbody>
    </table>
  </div>
);

const Cells = ({ columns, row }) =>
  columns.map(([heading, value]) => (
    <td key={heading} className="px-4 py-3 text-sm">
      {heading === 'Status' ? (
        <span
          className={`px-2 py-1 text-xs font-medium rounded-full ${
            row.status === 'present' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
          }`}
        >
          {value(row)}
        </span>
      ) : (
        value(row)
      )}
    </td>
  ));

const AttendanceReport = ({ params, filterSummary, refreshKey, onSelectStudent, unit, onUnitChange }) => {
  const [report, setReport] = useState(null);
  const [history, setHistory] = useState([]);
  const [status, setStatus] = useState('loading');
  const [chosenView, setChosenView] = useState('classes');
  const [openClass, setOpenClass] = useState(null);
  const [roster, setRoster] = useState(null);

  const studentSelected = Boolean(params.student);
  const views = studentSelected ? STUDENT_VIEWS : ALL_VIEWS;
  const view = views.includes(chosenView) ? chosenView : views[0];

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    setOpenClass(null);
    Promise.all([
      api.get('/reports/attendance/summary/', { params }),
      params.student ? fetchRecords(params) : [],
    ])
      .then(([{ data }, records]) => {
        if (cancelled) return;
        setReport(data);
        setHistory(records);
        setStatus('ready');
      })
      .catch((error) => {
        if (cancelled) return;
        console.error('Error fetching attendance report:', error);
        setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [params, refreshKey]);

  const trends = useMemo(
    () => attendanceTrends(report?.classes || [], unit, studentSelected),
    [report, unit, studentSelected]
  );

  const rowsFor = (name) => (name === 'history' ? history : report[name]);

  const toggleClass = async (row) => {
    const key = classKey(row);
    if (openClass === key) {
      setOpenClass(null);
      return;
    }
    setOpenClass(key);
    setRoster(null);
    try {
      const records = await fetchRecords({
        course: row.course,
        intake: row.intake,
        semester: row.semester,
        subject: row.subject_id,
        date_from: row.date,
        date_to: row.date,
      });
      setRoster({ key, records });
    } catch (error) {
      console.error('Error fetching class attendance:', error);
      toast.error('Could not load this class');
      setOpenClass(null);
    }
  };

  const exportPdf = () => {
    const { totals } = report;
    const student = studentSelected ? report.students[0] : null;
    downloadPdf(reportFileName('attendance_report', student?.student_id), {
      title: 'Attendance Report',
      details: [
        ...(student ? [`Student: ${student.student_name} (${student.student_id})`] : []),
        `Filters: ${filterSummary}`,
      ],
      stats: [
        ['Classes held', totals.classes_held.toLocaleString()],
        ['Present', totals.present.toLocaleString()],
        ['Absent', totals.absent.toLocaleString()],
        ['Attendance', `${totals.attendance_rate}%`],
      ],
      sections: [
        ...trends,
        rateBars(report.subjects, (row) => row.subject_code, 'Attendance rate by subject (lowest first)'),
        ...(studentSelected
          ? []
          : [rateBars(report.intakes, (row) => `${row.course} ${row.intake}`, 'Attendance rate by intake (lowest first)')]),
        ...(studentSelected
          ? STUDENT_VIEWS
          : ['courses', 'intakes', 'semesters', 'subjects', 'classes', 'students']
        ).map((name) => ({
          title: VIEWS[name].title,
          head: heads(VIEWS[name].columns),
          body: cells(VIEWS[name].columns, rowsFor(name)),
        })),
      ],
    });
  };

  const exportViewCsv = () => {
    const { columns } = VIEWS[view];
    const student = studentSelected ? report.students[0] : null;
    downloadCsv(
      reportFileName('attendance', view, student?.student_id),
      heads(columns),
      cells(columns, rowsFor(view))
    );
    toast.success('Attendance table downloaded');
  };

  const exportAllRecordsCsv = async () => {
    try {
      const records = await fetchRecords(params);
      const columns = [
        ...VIEWS.history.columns.slice(0, 2),
        ['Intake', (row) => row.intake],
        ...VIEWS.history.columns.slice(2, 4),
        ...ROSTER_COLUMNS,
      ];
      downloadCsv(reportFileName('attendance_all_records'), heads(columns), cells(columns, records));
      toast.success('Attendance records downloaded');
    } catch (error) {
      console.error('Error exporting attendance records:', error);
      toast.error('Could not download the records');
    }
  };

  const exportClassPdf = (row) => {
    downloadPdf(reportFileName('class_attendance', row.subject_code, row.date), {
      title: 'Class Attendance',
      details: [
        `Subject: ${subject(row)}`,
        `Date: ${formatDate(row.date)} | Course: ${row.course} | Intake: ${row.intake} | Semester: ${row.semester}`,
      ],
      stats: [
        ['Students', row.total_students],
        ['Present', row.present],
        ['Absent', row.absent],
        ['Attendance', rate(row)],
      ],
      sections: [
        {
          title: 'Present and absent',
          chart: {
            type: 'bars',
            color: CHART_COLORS.blue,
            rows: [['Present', row.present], ['Absent', row.absent]].map(([label, value]) => ({
              label,
              value,
              text: `${value} students`,
            })),
          },
        },
        { title: 'Students', head: heads(ROSTER_COLUMNS), body: cells(ROSTER_COLUMNS, roster.records) },
      ],
    });
  };

  if (status === 'loading') {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <p className="bg-white rounded-xl border border-gray-100 text-red-600 text-center py-10">
        Could not load the attendance report. Use Refresh to try again.
      </p>
    );
  }

  const { totals } = report;
  const rows = rowsFor(view);
  const { columns, title } = VIEWS[view];
  const stats = [
    ['Classes Held', totals.classes_held, 'bg-blue-50 text-blue-800'],
    ...(studentSelected ? [] : [['Students', totals.student_count, 'bg-purple-50 text-purple-800']]),
    ['Present', totals.present, 'bg-green-50 text-green-800'],
    ['Absent', totals.absent, 'bg-red-50 text-red-800'],
    ['Attendance', `${totals.attendance_rate}%`, 'bg-orange-50 text-orange-800'],
  ];

  const renderRow = (row) => {
    if (view === 'students') {
      return (
        <tr
          key={row.id}
          tabIndex={0}
          onClick={() => onSelectStudent(String(row.id))}
          onKeyDown={(event) => event.key === 'Enter' && onSelectStudent(String(row.id))}
          title="Show this student's history"
          className="hover:bg-blue-50 cursor-pointer"
        >
          <Cells columns={columns} row={row} />
        </tr>
      );
    }
    if (view !== 'classes') {
      return (
        <tr key={row.id ?? heads(columns).map((_, index) => columns[index][1](row)).join('|')} className="hover:bg-gray-50">
          <Cells columns={columns} row={row} />
        </tr>
      );
    }

    const key = classKey(row);
    const isOpen = openClass === key;
    return (
      <Fragment key={key}>
        <tr className="hover:bg-blue-50 cursor-pointer" onClick={() => toggleClass(row)}>
          <td className="px-4 py-3 text-sm whitespace-nowrap">
            <button
              type="button"
              aria-expanded={isOpen}
              aria-label={`${isOpen ? 'Hide' : 'Show'} students for ${subject(row)} on ${formatDate(row.date)}`}
              className="inline-flex items-center gap-1"
            >
              {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
              {formatDate(row.date)}
            </button>
          </td>
          <Cells columns={columns.slice(1)} row={row} />
        </tr>
        {isOpen && (
          <tr>
            <td colSpan={columns.length} className="bg-gray-50 px-6 py-4">
              {roster?.key === key ? (
                <>
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-sm font-medium text-gray-700">
                      {roster.records.length} students in this class
                    </p>
                    <button
                      onClick={() => exportClassPdf(row)}
                      className="flex items-center gap-2 px-3 py-1.5 text-sm border border-gray-300 bg-white text-gray-700 rounded-lg hover:bg-gray-100"
                    >
                      <FileText className="w-4 h-4" /> Class PDF
                    </button>
                  </div>
                  <DataTable
                    columns={ROSTER_COLUMNS}
                    rows={roster.records}
                    renderRow={(record) => (
                      <tr key={record.id}>
                        <Cells columns={ROSTER_COLUMNS} row={record} />
                      </tr>
                    )}
                  />
                </>
              ) : (
                <p className="text-sm text-gray-500">Loading students...</p>
              )}
            </td>
          </tr>
        )}
      </Fragment>
    );
  };

  return (
    <div className="space-y-6">
      <div className={`grid grid-cols-2 gap-4 ${studentSelected ? 'md:grid-cols-4' : 'md:grid-cols-5'}`}>
        {stats.map(([label, value, color]) => (
          <div key={label} className={`p-4 rounded-lg ${color}`}>
            <p className="text-sm mb-1">{label}</p>
            <p className="text-2xl font-bold">{value}</p>
          </div>
        ))}
      </div>

      <TrendCard
        title="Attendance Progress by Date"
        subtitle={filterSummary}
        charts={trends}
        unit={unit}
        onUnitChange={onUnitChange}
        emptyText="No attendance matches these filters."
      />

      <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-lg font-semibold text-gray-800">{title}</h3>
            <p className="text-sm text-gray-600">{filterSummary}</p>
          </div>
          {rows.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <button
                onClick={exportPdf}
                className="flex items-center gap-2 px-3 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700"
              >
                <FileText className="w-4 h-4" /> Full report PDF
              </button>
              <button
                onClick={exportViewCsv}
                className="flex items-center gap-2 px-3 py-2 text-sm border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50"
              >
                <Download className="w-4 h-4" /> This table CSV
              </button>
              {!studentSelected && (
                <button
                  onClick={exportAllRecordsCsv}
                  className="flex items-center gap-2 px-3 py-2 text-sm border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50"
                >
                  <Download className="w-4 h-4" /> All records CSV
                </button>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2 mb-4">
          {views.map((name) => (
            <button
              key={name}
              onClick={() => setChosenView(name)}
              aria-pressed={view === name}
              className={`px-3 py-1.5 text-sm rounded-lg ${
                view === name ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              {VIEWS[name].label}
            </button>
          ))}
        </div>

        {rows.length > 0 ? (
          <DataTable columns={columns} rows={rows} renderRow={renderRow} />
        ) : (
          <p className="text-gray-500 text-center py-10">No attendance matches these filters.</p>
        )}
      </div>
    </div>
  );
};

export default AttendanceReport;
