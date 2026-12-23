import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  BarChart3, DollarSign, TrendingUp, FileText,
  Calendar, CalendarCheck, Filter, RefreshCw, RotateCcw, Users, Wallet
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import toast from 'react-hot-toast';
import api from '../services/api';
import SearchableSelect from '../components/common/SearchableSelect';
import AttendanceReport from '../components/reports/AttendanceReport';
import StudentPaymentLedger from '../components/reports/StudentPaymentLedger';
import ResultReport from '../components/reports/ResultReport';
import StudentListReport from '../components/reports/StudentListReport';
import ExpenseReport from '../components/reports/ExpenseReport';
import TrendCard, { BarList } from '../components/reports/TrendCard';
import { downloadPdf, formatAmount, formatDate, reportFileName } from '../utils/reportExport';
import { FEE_TYPES, feeTypeLabel as labelOf } from '../utils/feeTypes';
import { CHART_COLORS, compareBars, moneyTrends } from '../utils/trends';
import { withNewIntakes } from '../utils/intakes';
import { downloadExpensePdf, expenseCategory, expensePayee } from '../utils/expenses';
import { useAuth } from '../context/AuthContext';
import { canAddRecords } from '../utils/roles';

// 'exam_fees' covers every exam fee type.
const PAYMENT_TYPES = [{ value: 'exam_fees', label: 'All Exam Fees' }, ...FEE_TYPES];

const feeTypeLabel = (value) => (value === 'exam_fees' ? 'All Exam Fees' : labelOf(value, 'Unknown'));

const COURSES = ['BBA', 'MBA', 'CSE', 'THM'];
const SEMESTERS = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];

const studentName = (student) =>
  `${student.user?.first_name || ''} ${student.user?.last_name || ''}`.trim();

const toOptions = (values) => values.map((value) => ({ value, label: value }));

const uniqueSorted = (values) =>
  [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b));

const ReportsPage = () => {
  const { user } = useAuth();
  // The server gives expenses to the same roles that may record them
  const canSeeExpenses = canAddRecords(user);
  const [activeTab, setActiveTab] = useState('payments');
  const [loading, setLoading] = useState(false);
  const [selectedCourse, setSelectedCourse] = useState('');
  const [selectedIntake, setSelectedIntake] = useState('');
  const [selectedSemester, setSelectedSemester] = useState('');
  const [selectedStudent, setSelectedStudent] = useState('');
  const [selectedPaymentType, setSelectedPaymentType] = useState('');
  const [selectedSubject, setSelectedSubject] = useState('');
  const [selectedMajor, setSelectedMajor] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedPayee, setSelectedPayee] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [students, setStudents] = useState([]);
  const [studentsStatus, setStudentsStatus] = useState('loading');
  const [subjects, setSubjects] = useState([]);
  const [majors, setMajors] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [expensesStatus, setExpensesStatus] = useState('loading');
  const [refreshKey, setRefreshKey] = useState(0);
  const latestRequest = useRef(0);

  // Payment Reports Data
  const [semesterWiseData, setSemesterWiseData] = useState([]);
  const [currentSemesterData, setCurrentSemesterData] = useState({ stats: {}, payments: [] });
  const [feeTypeData, setFeeTypeData] = useState([]);
  const [dailyData, setDailyData] = useState([]);

  // Date charts on every tab: one point per 'day', 'week' or 'month'
  const [unit, setUnit] = useState('day');

  // Fetch students, subjects and majors for filters
  useEffect(() => {
    const fetchInitialData = async () => {
      try {
        const [studentsRes, subjectsRes, majorsRes] = await Promise.all([
          api.get('/accounts/students/', { params: { page_size: 10000 } }),
          api.get('/academics/subjects/', { params: { page_size: 10000 } }),
          api.get('/academics/majors/', { params: { page_size: 100 } })
        ]);
        setStudents(studentsRes.data.results || studentsRes.data || []);
        setSubjects(subjectsRes.data.results || subjectsRes.data || []);
        setMajors(majorsRes.data.results || majorsRes.data || []);
        setStudentsStatus('ready');
      } catch (error) {
        console.error('Error fetching initial data:', error);
        toast.error('Failed to load filter options');
        setStudentsStatus('error');
      }
    };
    fetchInitialData();
  }, [refreshKey]);

  useEffect(() => {
    if (activeTab !== 'expenses') return undefined;
    let cancelled = false;
    setExpensesStatus('loading');
    api
      .get('/payments/expenses/', { params: { page_size: 10000 } })
      .then(({ data }) => {
        if (cancelled) return;
        setExpenses(data.results || data || []);
        setExpensesStatus('ready');
      })
      .catch((error) => {
        if (cancelled) return;
        console.error('Error fetching expenses:', error);
        toast.error('Failed to load expenses');
        setExpensesStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, refreshKey]);

  // Intakes that have students, plus newly opened ones, in numeric order
  const intakes = useMemo(() => {
    const matching = students.filter(s => !selectedCourse || s.course === selectedCourse);
    return withNewIntakes(matching.map(s => s.intake).filter(Boolean), selectedCourse);
  }, [students, selectedCourse]);

  // Students for the chosen course/intake/semester. On the attendance tab the
  // semester is the one a class was held in, so it must not hide students who
  // have since moved on.
  const filteredStudents = useMemo(() => students.filter(s =>
    (!selectedCourse || s.course === selectedCourse) &&
    (!selectedIntake || s.intake === selectedIntake) &&
    (!selectedSemester || activeTab === 'attendance' || s.semester === selectedSemester)
  ), [students, selectedCourse, selectedIntake, selectedSemester, activeTab]);

  const studentOptions = useMemo(() => filteredStudents.map(s => ({
    value: String(s.id),
    label: `${s.student_id} - ${s.user?.first_name || ''} ${s.user?.last_name || ''}`.trim(),
  })), [filteredStudents]);

  const listedStudents = useMemo(
    () => filteredStudents.filter(s => !selectedStudent || String(s.id) === selectedStudent),
    [filteredStudents, selectedStudent]
  );

  const subjectOptions = useMemo(() => subjects
    .filter(s =>
      (!selectedCourse || s.course_code === selectedCourse) &&
      (!selectedSemester || s.semester === selectedSemester))
    .map(s => ({ value: String(s.id), label: `${s.code} - ${s.name}` })),
  [subjects, selectedCourse, selectedSemester]);

  // Drop selections that the other filters no longer allow
  useEffect(() => {
    if (students.length === 0) return;
    if (selectedIntake && !intakes.includes(selectedIntake)) setSelectedIntake('');
    if (selectedStudent && !studentOptions.some(o => o.value === selectedStudent)) setSelectedStudent('');
  }, [students, intakes, selectedIntake, studentOptions, selectedStudent]);

  useEffect(() => {
    if (subjects.length === 0) return;
    if (selectedSubject && !subjectOptions.some(o => o.value === selectedSubject)) setSelectedSubject('');
  }, [subjects, subjectOptions, selectedSubject]);

  const selectedStudentInfo = students.find(s => String(s.id) === selectedStudent);
  const dateRangeInvalid = Boolean(dateFrom && dateTo && dateFrom > dateTo);

  const cohortParams = useMemo(() => {
    const params = {};
    if (selectedCourse) params.course = selectedCourse;
    if (selectedIntake) params.intake = selectedIntake;
    if (selectedSemester) params.semester = selectedSemester;
    if (selectedStudent) params.student = selectedStudent;
    return params;
  }, [selectedCourse, selectedIntake, selectedSemester, selectedStudent]);

  const dateParams = useMemo(() => {
    const params = {};
    if (dateRangeInvalid) return params;
    if (dateFrom) params.date_from = dateFrom;
    if (dateTo) params.date_to = dateTo;
    return params;
  }, [dateFrom, dateTo, dateRangeInvalid]);

  const paymentParams = useMemo(() => ({
    ...cohortParams,
    ...dateParams,
    ...(selectedPaymentType && { fee_type: selectedPaymentType }),
  }), [cohortParams, dateParams, selectedPaymentType]);

  const attendanceParams = useMemo(() => ({
    ...cohortParams,
    ...dateParams,
    ...(selectedSubject && { subject: selectedSubject }),
  }), [cohortParams, dateParams, selectedSubject]);

  const resultParams = useMemo(() => ({
    ...cohortParams,
    ...dateParams,
    ...(selectedMajor && { major: selectedMajor }),
  }), [cohortParams, dateParams, selectedMajor]);

  const categoryOptions = useMemo(
    () => toOptions(uniqueSorted(expenses.map(expenseCategory))),
    [expenses]
  );
  const payeeOptions = useMemo(
    () => toOptions(uniqueSorted(expenses
      .filter(e => !selectedCategory || expenseCategory(e) === selectedCategory)
      .map(expensePayee))),
    [expenses, selectedCategory]
  );

  const listedExpenses = useMemo(() => expenses.filter(e =>
    (!selectedCategory || expenseCategory(e) === selectedCategory) &&
    (!selectedPayee || expensePayee(e) === selectedPayee) &&
    (!dateParams.date_from || e.expense_date >= dateParams.date_from) &&
    (!dateParams.date_to || e.expense_date <= dateParams.date_to)
  ), [expenses, selectedCategory, selectedPayee, dateParams]);

  // Drop expense selections that no longer exist, or do not fit the category
  useEffect(() => {
    if (expenses.length === 0) return;
    if (selectedCategory && !categoryOptions.some(o => o.value === selectedCategory)) setSelectedCategory('');
    if (selectedPayee && !payeeOptions.some(o => o.value === selectedPayee)) setSelectedPayee('');
  }, [expenses, categoryOptions, selectedCategory, payeeOptions, selectedPayee]);

  // Human-readable filters, shown on screen and printed on downloads
  const filterSummary = useMemo(() => {
    const parts = [];
    if (activeTab === 'expenses') {
      if (selectedCategory) parts.push(selectedCategory);
      if (selectedPayee) parts.push(`paid to ${selectedPayee}`);
    } else {
      if (selectedCourse) parts.push(selectedCourse);
      if (selectedIntake) parts.push(`${selectedIntake} intake`);
      if (selectedSemester) parts.push(`${selectedSemester} semester`);
    }
    if (activeTab === 'payments' && selectedPaymentType) parts.push(feeTypeLabel(selectedPaymentType));
    if (activeTab === 'attendance' && selectedSubject) {
      parts.push(subjectOptions.find(o => o.value === selectedSubject)?.label);
    }
    if (activeTab === 'results' && selectedMajor) {
      parts.push(majors.find(m => String(m.id) === selectedMajor)?.name);
    }
    if (activeTab === 'students') {
      // This list has no date filter
      if (selectedStudentInfo) parts.push(studentName(selectedStudentInfo));
      if (parts.length === 0) parts.push('all students');
    } else if (dateParams.date_from && dateParams.date_to) {
      parts.push(`${formatDate(dateFrom)} to ${formatDate(dateTo)}`);
    } else if (dateParams.date_from) {
      parts.push(`from ${formatDate(dateFrom)}`);
    } else if (dateParams.date_to) {
      parts.push(`up to ${formatDate(dateTo)}`);
    } else {
      parts.push('all dates');
    }
    const text = parts.filter(Boolean).join(', ');
    return text.charAt(0).toUpperCase() + text.slice(1);
  }, [activeTab, selectedCourse, selectedIntake, selectedSemester, selectedPaymentType,
    selectedSubject, subjectOptions, selectedMajor, majors, dateParams, dateFrom, dateTo,
    selectedStudentInfo, selectedCategory, selectedPayee]);

  const summaryTitle = selectedStudentInfo
    ? `Fee Summary (${selectedStudentInfo.student_id})`
    : `Fee Summary (${selectedSemester ? `${selectedSemester} semester` : 'all semesters'})`;

  const handleResetFilters = () => {
    setSelectedCourse('');
    setSelectedIntake('');
    setSelectedSemester('');
    setSelectedStudent('');
    setSelectedPaymentType('');
    setSelectedSubject('');
    setSelectedMajor('');
    setSelectedCategory('');
    setSelectedPayee('');
    setDateFrom('');
    setDateTo('');
  };

  // Determine if the current course+semester combination has majors
  const hasMajorsForSelection = useMemo(() => {
    if (!selectedCourse || !selectedSemester) return false;
    // BBA has majors in 7th and 8th semester
    if (selectedCourse === 'BBA' && (selectedSemester === '7th' || selectedSemester === '8th')) return true;
    // MBA has majors in 2nd semester
    if (selectedCourse === 'MBA' && selectedSemester === '2nd') return true;
    return false;
  }, [selectedCourse, selectedSemester]);

  // Get available majors for the selected course
  const availableMajors = useMemo(() => {
    if (!hasMajorsForSelection) return [];
    return majors.filter(m => m.course === selectedCourse);
  }, [hasMajorsForSelection, majors, selectedCourse]);

  // Reset major when course/semester changes
  useEffect(() => {
    if (!hasMajorsForSelection) {
      setSelectedMajor('');
    }
  }, [hasMajorsForSelection]);

  const fetchPaymentReports = useCallback(async () => {
    const request = ++latestRequest.current;
    setLoading(true);
    try {
      const params = paymentParams;
      const [semesterRes, currentRes, feeTypeRes, dailyRes] = await Promise.all([
        api.get('/reports/payments/semester_wise/', { params }),
        api.get('/reports/payments/current_semester/', { params }),
        api.get('/reports/payments/fee_type_summary/', { params }),
        api.get('/reports/payments/daily/', { params }),
      ]);
      // Ignore answers to filters that have since changed
      if (request !== latestRequest.current) return;

      setSemesterWiseData(semesterRes.data.data || []);
      setCurrentSemesterData(currentRes.data || { stats: {}, payments: [] });
      setFeeTypeData(feeTypeRes.data.data || []);
      setDailyData(dailyRes.data.data || []);
    } catch (error) {
      if (request !== latestRequest.current) return;
      console.error('Error fetching payment reports:', error);
      toast.error('Failed to load fee reports');
    } finally {
      if (request === latestRequest.current) setLoading(false);
    }
  }, [paymentParams]);

  useEffect(() => {
    if (activeTab === 'payments') {
      fetchPaymentReports();
    } else {
      // The other reports load their own data
      latestRequest.current += 1;
      setLoading(false);
    }
  }, [activeTab, refreshKey, fetchPaymentReports]);

  const paymentTrends = useMemo(
    () => moneyTrends(
      dailyData.map((day) => ({ date: day.date, amount: day.total_amount })),
      unit,
      { field: 'amount', amountTitle: 'Fees received by date (৳)', totalTitle: 'Total received so far (৳)' }
    ),
    [dailyData, unit]
  );

  const feeTypeChart = useMemo(
    () => compareBars(feeTypeData, (item) => feeTypeLabel(item.fee_type), { amountOf: (item) => item.total_amount }),
    [feeTypeData]
  );

  const exportPaymentReport = () => {
    const { stats } = currentSemesterData;
    const tk = (value) => `Tk ${formatAmount(value)}`;
    let received = 0;
    downloadPdf(reportFileName('payment_report', selectedCourse, selectedStudentInfo?.student_id), {
      title: 'Fee Report',
      details: [
        ...(selectedStudentInfo ? [`Student: ${studentName(selectedStudentInfo)} (${selectedStudentInfo.student_id})`] : []),
        `Filters: ${filterSummary}`,
      ],
      stats: [
        ['Total amount', tk(stats.total_amount)],
        ['Net after discounts', tk(stats.net_amount)],
        ['Fee Records', formatAmount(stats.payment_count)],
        ['Students', formatAmount(stats.student_count)],
      ],
      sections: [
        {
          title: 'Fees received by date (Tk)',
          head: ['Date', 'Fee Records', 'Amount', 'Discount', 'Total So Far'],
          body: dailyData.map((day) => {
            received += day.total_amount;
            return [
              formatDate(day.date),
              day.payment_count,
              formatAmount(day.total_amount),
              formatAmount(day.total_discount),
              formatAmount(received),
            ];
          }),
          foot: [
            'Total', stats.payment_count, formatAmount(stats.total_amount), formatAmount(stats.total_discount), '',
          ],
        },
        ...(selectedStudent ? [] : [{
          title: 'Semester summary (Tk)',
          head: ['Semester', 'Total Amount', 'Discount', 'Net Amount', 'Fee Records', 'Students'],
          body: semesterWiseData.map((row) => [
            row.semester || 'Not set',
            formatAmount(row.total_amount),
            formatAmount(row.total_discount),
            formatAmount(row.net_amount),
            row.payment_count,
            row.student_count,
          ]),
        }]),
      ],
    });
  };

  return (
    <div className="p-6">
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-3xl font-bold text-gray-800 flex items-center gap-3">
          <BarChart3 className="w-8 h-8 text-blue-600" />
          Reports
        </h1>
        <p className="text-gray-600 mt-2">{canSeeExpenses
            ? 'View fee, attendance, academic, student and expense reports'
            : 'View fee, attendance, academic and student reports'}</p>
      </div>

      {/* Tab Navigation */}
      <div className="flex flex-wrap gap-4 mb-6">
        <button
          onClick={() => setActiveTab('payments')}
          className={`px-6 py-3 rounded-lg font-medium transition-all ${
            activeTab === 'payments'
              ? 'bg-blue-600 text-white shadow-lg'
              : 'bg-white text-gray-700 hover:bg-gray-100 border border-gray-200'
          }`}
        >
          <DollarSign className="w-5 h-5 inline-block mr-2" />
          Fee Reports
        </button>
        <button
          onClick={() => setActiveTab('attendance')}
          className={`px-6 py-3 rounded-lg font-medium transition-all ${
            activeTab === 'attendance'
              ? 'bg-green-600 text-white shadow-lg'
              : 'bg-white text-gray-700 hover:bg-gray-100 border border-gray-200'
          }`}
        >
          <CalendarCheck className="w-5 h-5 inline-block mr-2" />
          Attendance Report
        </button>
        <button
          onClick={() => setActiveTab('results')}
          className={`px-6 py-3 rounded-lg font-medium transition-all ${
            activeTab === 'results'
              ? 'bg-purple-600 text-white shadow-lg'
              : 'bg-white text-gray-700 hover:bg-gray-100 border border-gray-200'
          }`}
        >
          <TrendingUp className="w-5 h-5 inline-block mr-2" />
          Result Reports
        </button>
        <button
          onClick={() => setActiveTab('students')}
          className={`px-6 py-3 rounded-lg font-medium transition-all ${
            activeTab === 'students'
              ? 'bg-orange-600 text-white shadow-lg'
              : 'bg-white text-gray-700 hover:bg-gray-100 border border-gray-200'
          }`}
        >
          <Users className="w-5 h-5 inline-block mr-2" />
          Student List
        </button>
        {canSeeExpenses && (
          <button
            onClick={() => setActiveTab('expenses')}
            className={`px-6 py-3 rounded-lg font-medium transition-all ${
              activeTab === 'expenses'
                ? 'bg-red-600 text-white shadow-lg'
                : 'bg-white text-gray-700 hover:bg-gray-100 border border-gray-200'
            }`}
          >
            <Wallet className="w-5 h-5 inline-block mr-2" />
            Expenses Report
          </button>
        )}
      </div>

      {/* Filters and Export */}
      <div className="bg-white rounded-xl shadow-sm p-6 mb-6 border border-gray-100">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Filter className="w-5 h-5 text-gray-500" />
            <h3 className="font-semibold text-gray-700">Filters</h3>
          </div>
          {activeTab === 'payments' && !loading && dailyData.length > 0 && (
            <button
              onClick={exportPaymentReport}
              className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-blue-600 to-purple-600 text-white rounded-lg hover:from-blue-700 hover:to-purple-700 transition-all shadow-md"
            >
              <FileText className="w-4 h-4" />
              Export Report PDF
            </button>
          )}
          {activeTab === 'expenses' && expensesStatus === 'ready' && listedExpenses.length > 0 && (
            <button
              onClick={() => downloadExpensePdf(listedExpenses, filterSummary, unit)}
              className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-blue-600 to-purple-600 text-white rounded-lg hover:from-blue-700 hover:to-purple-700 transition-all shadow-md"
            >
              <FileText className="w-4 h-4" />
              Export Report PDF
            </button>
          )}
        </div>
        {/* Row 1: Course/Intake/Semester/Student */}
        {activeTab !== 'expenses' && (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-4">
            <SearchableSelect
              label="Course"
              value={selectedCourse}
              onChange={setSelectedCourse}
              options={toOptions(COURSES)}
              placeholder="All Courses"
            />
            <SearchableSelect
              label="Intake"
              value={selectedIntake}
              onChange={setSelectedIntake}
              options={toOptions(intakes)}
              placeholder="All Intakes"
            />
            <SearchableSelect
              label="Semester"
              value={selectedSemester}
              onChange={setSelectedSemester}
              options={toOptions(SEMESTERS)}
              placeholder="All Semesters"
            />
            <SearchableSelect
              label="Student"
              value={selectedStudent}
              onChange={setSelectedStudent}
              options={studentOptions}
              placeholder={`All Students (${studentOptions.length})`}
            />
          </div>
        )}
        {/* Row 2: Payment type, subject or expense filters, and date range */}
        {activeTab !== 'students' && (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-4">
              {activeTab === 'payments' && (
                <SearchableSelect
                  label="Fee Type"
                  value={selectedPaymentType}
                  onChange={setSelectedPaymentType}
                  options={PAYMENT_TYPES}
                  placeholder="All Fee Types"
                />
              )}
              {activeTab === 'attendance' && (
                <SearchableSelect
                  label="Subject"
                  value={selectedSubject}
                  onChange={setSelectedSubject}
                  options={subjectOptions}
                  placeholder="All Subjects"
                />
              )}
              {activeTab === 'expenses' && (
                <>
                  <SearchableSelect
                    label="Category"
                    value={selectedCategory}
                    onChange={setSelectedCategory}
                    options={categoryOptions}
                    placeholder="All Categories"
                  />
                  <SearchableSelect
                    label="Paid To"
                    value={selectedPayee}
                    onChange={setSelectedPayee}
                    options={payeeOptions}
                    placeholder="Everyone"
                  />
                </>
              )}
              <div>
                <label htmlFor="report-date-from" className="block text-xs font-medium text-gray-500 mb-1">From Date</label>
                <input
                  id="report-date-from"
                  type="date"
                  value={dateFrom}
                  max={dateTo || undefined}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label htmlFor="report-date-to" className="block text-xs font-medium text-gray-500 mb-1">To Date</label>
                <input
                  id="report-date-to"
                  type="date"
                  value={dateTo}
                  min={dateFrom || undefined}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                />
              </div>
              {dateRangeInvalid && (
                <p role="alert" className="md:col-span-4 text-sm text-red-600">
                  The From date is after the To date, so dates are not being applied.
                </p>
              )}
          </div>
        )}
        {/* Row 2b: Major Filter (only for results tab when course+semester has majors) */}
        {activeTab === 'results' && hasMajorsForSelection && availableMajors.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-4">
            <div>
              <SearchableSelect
                label="Major/Specialization (optional)"
                value={selectedMajor}
                onChange={setSelectedMajor}
                options={availableMajors.map(m => ({ value: String(m.id), label: m.name }))}
                placeholder={`All Majors (${availableMajors.length})`}
              />
            </div>
            <div className="md:col-span-3 flex items-end">
              <p className="text-xs text-gray-500 italic">
                {selectedCourse} {selectedSemester} semester has specializations. Select a major to filter results.
              </p>
            </div>
          </div>
        )}
        {/* Row 3: Actions */}
        <div className="flex gap-4">
          <button
            onClick={() => setRefreshKey(key => key + 1)}
            disabled={loading}
            className="flex items-center justify-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            onClick={handleResetFilters}
            className="flex items-center justify-center gap-2 px-4 py-2 border border-red-200 text-red-700 bg-red-50 rounded-lg hover:bg-red-100"
          >
            <RotateCcw className="w-4 h-4" />
            Reset Filters
          </button>
        </div>
      </div>

      {activeTab === 'attendance' && (
        <AttendanceReport
          params={attendanceParams}
          filterSummary={filterSummary}
          refreshKey={refreshKey}
          onSelectStudent={setSelectedStudent}
          unit={unit}
          onUnitChange={setUnit}
        />
      )}

      {activeTab === 'results' && (
        <ResultReport
          params={resultParams}
          filterSummary={filterSummary}
          refreshKey={refreshKey}
          student={selectedStudentInfo && {
            name: studentName(selectedStudentInfo),
            student_id: selectedStudentInfo.student_id,
          }}
          unit={unit}
          onUnitChange={setUnit}
        />
      )}

      {activeTab === 'students' && (
        <StudentListReport
          students={listedStudents}
          status={studentsStatus}
          filterSummary={filterSummary}
          refreshKey={refreshKey}
        />
      )}

      {activeTab === 'expenses' && (
        <ExpenseReport
          expenses={listedExpenses}
          status={expensesStatus}
          filterSummary={filterSummary}
          unit={unit}
          onUnitChange={setUnit}
        />
      )}

      {/* Kept mounted while other figures reload */}
      {activeTab === 'payments' && (
        <div className="mb-6">
          <TrendCard
            title="Fee Progress by Date"
            subtitle={selectedStudentInfo
              ? `${studentName(selectedStudentInfo)} (${selectedStudentInfo.student_id}) · ${filterSummary}`
              : filterSummary}
            charts={paymentTrends}
            unit={unit}
            onUnitChange={setUnit}
            emptyText={loading ? 'Loading fees...' : 'No fees match these filters.'}
          />
        </div>
      )}

      {activeTab === 'payments' && selectedStudent && (
        <div className="mb-6">
          <StudentPaymentLedger params={paymentParams} filterSummary={filterSummary} refreshKey={refreshKey} />
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
        </div>
      ) : (
        <>
          {/* Payment Reports */}
          {activeTab === 'payments' && (
            <div className="space-y-6">
              {/* Semester-wise Payment Chart */}
              {!selectedStudent && (
                <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
                  <h3 className="text-lg font-semibold text-gray-800 flex items-center gap-2 mb-4">
                    <Calendar className="w-5 h-5 text-blue-600" />
                    Semester-wise Fees
                  </h3>
                  {semesterWiseData.length > 0 ? (
                    <ResponsiveContainer width="100%" height={300}>
                      <BarChart data={semesterWiseData}>
                        <CartesianGrid vertical={false} stroke="#e7e7e7" />
                        <XAxis dataKey="semester" />
                        <YAxis width={80} tickFormatter={(value) => value.toLocaleString()} />
                        <Legend />
                        <Tooltip formatter={(value) => `৳${value.toLocaleString()}`} />
                        <Bar dataKey="total_amount" fill={CHART_COLORS.blue} maxBarSize={24} name="Total Amount" />
                        <Bar dataKey="net_amount" fill={CHART_COLORS.orange} maxBarSize={24} name="Net Amount" />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <p className="text-gray-500 text-center py-10">No semester fee data available</p>
                  )}
                </div>
              )}

              {/* Current Semester Stats */}
              <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
                <h3 className="text-lg font-semibold text-gray-800 mb-4">
                  {summaryTitle}
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div className="p-4 bg-blue-50 rounded-lg">
                    <p className="text-sm text-blue-600 mb-1">Total Amount</p>
                    <p className="text-2xl font-bold text-blue-800">
                      ৳{currentSemesterData.stats?.total_amount?.toLocaleString() || 0}
                    </p>
                  </div>
                  <div className="p-4 bg-green-50 rounded-lg">
                    <p className="text-sm text-green-600 mb-1">Net Amount</p>
                    <p className="text-2xl font-bold text-green-800">
                      ৳{currentSemesterData.stats?.net_amount?.toLocaleString() || 0}
                    </p>
                  </div>
                  <div className="p-4 bg-purple-50 rounded-lg">
                    <p className="text-sm text-purple-600 mb-1">Fee Records</p>
                    <p className="text-2xl font-bold text-purple-800">
                      {currentSemesterData.stats?.payment_count || 0}
                    </p>
                  </div>
                  <div className="p-4 bg-orange-50 rounded-lg">
                    <p className="text-sm text-orange-600 mb-1">Students</p>
                    <p className="text-2xl font-bold text-orange-800">
                      {currentSemesterData.stats?.student_count || 0}
                    </p>
                  </div>
                </div>
              </div>

              {/* Fee Type Distribution */}
              <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
                <h3 className="text-lg font-semibold text-gray-800 flex items-center gap-2 mb-4">
                  <DollarSign className="w-5 h-5 text-green-600" />
                  Fees by Type
                </h3>
                {feeTypeData.length > 0 ? (
                  <BarList chart={feeTypeChart} />
                ) : (
                  <p className="text-gray-500 text-center py-10">No fee type data available</p>
                )}
              </div>

              {!selectedStudent && (
                <StudentPaymentLedger params={paymentParams} filterSummary={filterSummary} refreshKey={refreshKey} />
              )}
            </div>
          )}

        </>
      )}
    </div>
  );
};

export default ReportsPage;
