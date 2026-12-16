import { useEffect, useMemo, useState } from 'react';
import { FileText } from 'lucide-react';
import api from '../../services/api';
import { downloadPdf, formatDate, reportFileName } from '../../utils/reportExport';
import { gradeChart, resultTrends } from '../../utils/trends';
import TrendCard, { TrendChart } from './TrendCard';

const EXAM_HEAD = ['Exam', 'Type', 'Date', 'Students', 'Avg Marks', 'Pass Rate'];

const oneDecimal = (value) => Math.round(value * 10) / 10;

const ResultReport = ({ params, filterSummary, refreshKey, student, unit, onUnitChange }) => {
  const [report, setReport] = useState(null);
  const [status, setStatus] = useState('loading');

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    Promise.all([
      api.get('/reports/results/exam_summary/', { params }),
      api.get('/reports/results/grade_distribution/', { params }),
    ])
      .then(([exams, grades]) => {
        if (cancelled) return;
        setReport({ exams: exams.data.data, grades: grades.data.distribution });
        setStatus('ready');
      })
      .catch((error) => {
        if (cancelled) return;
        console.error('Error fetching result reports:', error);
        setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [params, refreshKey]);

  const isStudent = Boolean(student);
  const held = useMemo(() => (report?.exams || []).filter((exam) => exam.total_students > 0), [report]);
  const trends = useMemo(
    () =>
      resultTrends(
        held.map((exam) => ({
          date: exam.exam_date,
          marks: exam.average_percentage * exam.total_students,
          count: exam.total_students,
          passed: exam.passed,
          failed: exam.failed,
        })),
        unit,
        isStudent
      ),
    [held, unit, isStudent]
  );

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
        Could not load the result report. Use Refresh to try again.
      </p>
    );
  }

  const { exams } = report;
  const grades = gradeChart(report.grades);
  const taken = held.reduce((sum, exam) => sum + exam.total_students, 0);
  const passed = held.reduce((sum, exam) => sum + exam.passed, 0);
  const marks = held.reduce((sum, exam) => sum + exam.average_percentage * exam.total_students, 0);
  const stats = [
    ['Exams with results', held.length.toLocaleString()],
    ['Results', taken.toLocaleString()],
    ['Average mark', taken ? `${oneDecimal(marks / taken)}%` : '-'],
    ['Pass rate', taken ? `${oneDecimal((passed / taken) * 100)}%` : '-'],
  ];

  const exportPdf = () =>
    downloadPdf(reportFileName('result_report', student?.student_id), {
      title: 'Result Report',
      details: [
        ...(student ? [`Student: ${student.name} (${student.student_id})`] : []),
        `Filters: ${filterSummary}`,
      ],
      stats,
      sections: [
        ...trends,
        { title: 'Results by grade', chart: grades },
        {
          title: 'Exams by date',
          head: EXAM_HEAD,
          body: held.map((exam) => [
            exam.exam_name,
            exam.exam_type_display,
            formatDate(exam.exam_date),
            exam.total_students,
            `${exam.average_marks.toFixed(1)} / ${exam.total_marks}`,
            `${exam.pass_rate.toFixed(1)}%`,
          ]),
        },
      ],
    });

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-lg font-semibold text-gray-800">
              Result Summary{student && ` (${student.student_id})`}
            </h3>
            <p className="text-sm text-gray-600">{filterSummary}</p>
          </div>
          {held.length > 0 && (
            <button
              onClick={exportPdf}
              className="flex items-center gap-2 px-3 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700"
            >
              <FileText className="w-4 h-4" /> Export Report PDF
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {stats.map(([label, value]) => (
            <div key={label} className="p-4 rounded-lg bg-blue-50 text-blue-900">
              <p className="text-sm mb-1">{label}</p>
              <p className="text-2xl font-bold">{value}</p>
            </div>
          ))}
        </div>
      </div>

      <TrendCard
        title="Result Progress by Date"
        charts={trends}
        unit={unit}
        onUnitChange={onUnitChange}
        emptyText="No exam results match these filters."
      />

      <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
        <h3 className="text-lg font-semibold text-gray-800 mb-4">Grade Distribution</h3>
        {grades.points.length > 0 ? (
          <TrendChart chart={grades} />
        ) : (
          <p className="text-gray-500 text-center py-10">No grade data available</p>
        )}
      </div>

      <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
        <h3 className="text-lg font-semibold text-gray-800 mb-4">Exam Summary</h3>
        {exams.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  {EXAM_HEAD.map((heading) => (
                    <th key={heading} className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {exams.map((exam) => (
                  <tr key={exam.exam_id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 text-sm font-medium">{exam.exam_name}</td>
                    <td className="px-4 py-3 text-sm">{exam.exam_type_display}</td>
                    <td className="px-4 py-3 text-sm whitespace-nowrap">{formatDate(exam.exam_date)}</td>
                    <td className="px-4 py-3 text-sm">{exam.total_students}</td>
                    <td className="px-4 py-3 text-sm whitespace-nowrap">
                      {exam.total_students ? `${exam.average_marks.toFixed(1)} / ${exam.total_marks}` : '-'}
                    </td>
                    <td className="px-4 py-3">
                      {exam.total_students ? (
                        <span
                          className={`px-2 py-1 text-xs font-medium rounded-full ${
                            exam.pass_rate >= 70
                              ? 'bg-green-100 text-green-800'
                              : exam.pass_rate >= 50
                                ? 'bg-yellow-100 text-yellow-800'
                                : 'bg-red-100 text-red-800'
                          }`}
                        >
                          {exam.pass_rate.toFixed(1)}%
                        </span>
                      ) : (
                        <span className="text-sm text-gray-500">No results yet</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-gray-500 text-center py-10">No exam data available</p>
        )}
      </div>
    </div>
  );
};

export default ResultReport;
