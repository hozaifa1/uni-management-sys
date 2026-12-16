import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  BarChart3, DollarSign, TrendingUp, FileText,
  Calendar, CalendarCheck, Filter, RefreshCw, RotateCcw
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from 'recharts';
import toast from 'react-hot-toast';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import api from '../services/api';
import SearchableSelect from '../components/common/SearchableSelect';
import AttendanceReport from '../components/reports/AttendanceReport';
import StudentPaymentLedger from '../components/reports/StudentPaymentLedger';
import { formatDate } from '../utils/reportExport';

const COLORS = ['#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6', '#EC4899', '#06B6D4'];

// Values match Payment.FEE_TYPE_CHOICES; 'exam_fees' covers both exam types.
const PAYMENT_TYPES = [
  { value: 'tuition', label: 'Tuition Fee' },
  { value: 'exam_fees', label: 'All Exam Fees' },
  { value: 'mt_exam_fee', label: 'Midterm Exam Fee' },
  { value: 'nu_exam_fee', label: 'NU Exam Fee' },
  { value: 'admission_fee', label: 'Admission Fee' },
  { value: 'application_fee', label: 'Application Fee' },
  { value: 'semester_fee', label: 'Semester Fee' },
  { value: 'library_deposit', label: 'Library Deposit' },
  { value: 'library_fine', label: 'Library Fine' },
  { value: 'lab_fee', label: 'Lab Fee' },
  { value: 'fine', label: 'Fine' },
  { value: 'other', label: 'Other' },
];

const feeTypeLabel = (value) =>
  PAYMENT_TYPES.find((type) => type.value === value)?.label || value || 'Unknown';

const COURSES = ['BBA', 'MBA', 'CSE', 'THM'];
const SEMESTERS = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];

const toOptions = (values) => values.map((value) => ({ value, label: value }));

const ReportsPage = () => {
  const [activeTab, setActiveTab] = useState('payments');
  const [loading, setLoading] = useState(false);
  const [selectedCourse, setSelectedCourse] = useState('');
  const [selectedIntake, setSelectedIntake] = useState('');
  const [selectedSemester, setSelectedSemester] = useState('');
  const [selectedStudent, setSelectedStudent] = useState('');
  const [selectedPaymentType, setSelectedPaymentType] = useState('');
  const [selectedSubject, setSelectedSubject] = useState('');
  const [selectedMajor, setSelectedMajor] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [students, setStudents] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [majors, setMajors] = useState([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const latestRequest = useRef(0);

  // Payment Reports Data
  const [semesterWiseData, setSemesterWiseData] = useState([]);
  const [currentSemesterData, setCurrentSemesterData] = useState({ stats: {}, payments: [] });
  const [feeTypeData, setFeeTypeData] = useState([]);

  // Result Reports Data
  const [examSummaryData, setExamSummaryData] = useState([]);
  const [gradeDistribution, setGradeDistribution] = useState({});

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
      } catch (error) {
        console.error('Error fetching initial data:', error);
        toast.error('Failed to load filter options');
      }
    };
    fetchInitialData();
  }, []);

  // Intakes that actually have students, in numeric order
  const intakes = useMemo(() => {
    const matching = students.filter(s => !selectedCourse || s.course === selectedCourse);
    return [...new Set(matching.map(s => s.intake).filter(Boolean))]
      .sort((a, b) => parseInt(a) - parseInt(b));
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

  // Human-readable filters, shown on screen and printed on downloads
  const filterSummary = useMemo(() => {
    const parts = [];
    if (selectedCourse) parts.push(selectedCourse);
    if (selectedIntake) parts.push(`${selectedIntake} intake`);
    if (selectedSemester) parts.push(`${selectedSemester} semester`);
    if (activeTab === 'payments' && selectedPaymentType) parts.push(feeTypeLabel(selectedPaymentType));
    if (activeTab === 'attendance' && selectedSubject) {
      parts.push(subjectOptions.find(o => o.value === selectedSubject)?.label);
    }
    if (dateParams.date_from && dateParams.date_to) {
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
    selectedSubject, subjectOptions, dateParams, dateFrom, dateTo]);

  const summaryTitle = selectedStudentInfo
    ? `Payment Summary (${selectedStudentInfo.student_id})`
    : `Payment Summary (${selectedSemester ? `${selectedSemester} semester` : 'all semesters'})`;

  const handleResetFilters = () => {
    setSelectedCourse('');
    setSelectedIntake('');
    setSelectedSemester('');
    setSelectedStudent('');
    setSelectedPaymentType('');
    setSelectedSubject('');
    setSelectedMajor('');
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
      const [semesterRes, currentRes, feeTypeRes] = await Promise.all([
        api.get('/reports/payments/semester_wise/', { params }),
        api.get('/reports/payments/current_semester/', { params }),
        api.get('/reports/payments/fee_type_summary/', { params }),
      ]);
      // Ignore answers to filters that have since changed
      if (request !== latestRequest.current) return;

      setSemesterWiseData(semesterRes.data.data || []);
      setCurrentSemesterData(currentRes.data || { stats: {}, payments: [] });
      setFeeTypeData(feeTypeRes.data.data || []);
    } catch (error) {
      if (request !== latestRequest.current) return;
      console.error('Error fetching payment reports:', error);
      toast.error('Failed to load payment reports');
    } finally {
      if (request === latestRequest.current) setLoading(false);
    }
  }, [paymentParams]);

  const fetchResultReports = useCallback(async () => {
    const request = ++latestRequest.current;
    setLoading(true);
    try {
      const params = { ...cohortParams };
      if (selectedMajor) params.major = selectedMajor;

      // Fetch exam summary and grade distribution
      const [examRes, gradeRes] = await Promise.all([
        api.get('/reports/results/exam_summary/', { params }),
        api.get('/reports/results/grade_distribution/', { params }),
      ]);
      if (request !== latestRequest.current) return;

      setExamSummaryData(examRes.data.data || []);
      setGradeDistribution(gradeRes.data || {});
    } catch (error) {
      if (request !== latestRequest.current) return;
      console.error('Error fetching result reports:', error);
      toast.error('Failed to load result reports');
    } finally {
      if (request === latestRequest.current) setLoading(false);
    }
  }, [cohortParams, selectedMajor]);

  useEffect(() => {
    if (activeTab === 'payments') {
      fetchPaymentReports();
    } else if (activeTab === 'results') {
      fetchResultReports();
    } else {
      // The attendance report loads its own data
      latestRequest.current += 1;
      setLoading(false);
    }
  }, [activeTab, refreshKey, fetchPaymentReports, fetchResultReports]);

  // Single comprehensive PDF export that respects all filters
  const exportComprehensiveReportPDF = () => {
    const doc = new jsPDF();
    let yPos = 22;

    const studentInfo = selectedStudentInfo;

    // Title
    doc.setFontSize(18);
    doc.text('Comprehensive Payment Report', 14, yPos);
    yPos += 10;

    // Filter info
    doc.setFontSize(10);
    doc.text(`Generated: ${new Date().toLocaleDateString()}`, 14, yPos);
    yPos += 6;

    // Show applied filters
    const filters = [];
    if (selectedCourse) filters.push(`Course: ${selectedCourse}`);
    if (selectedIntake) filters.push(`Intake: ${selectedIntake}`);
    if (selectedSemester) filters.push(`Semester: ${selectedSemester}`);
    if (selectedPaymentType) filters.push(`Payment Type: ${feeTypeLabel(selectedPaymentType)}`);
    if (studentInfo) filters.push(`Student: ${studentInfo.user?.first_name} ${studentInfo.user?.last_name} (${studentInfo.student_id})`);

    if (dateParams.date_from) filters.push(`From: ${formatDate(dateFrom)}`);
    if (dateParams.date_to) filters.push(`To: ${formatDate(dateTo)}`);

    if (filters.length > 0) {
      const filterLines = doc.splitTextToSize(`Filters: ${filters.join(' | ')}`, 182);
      doc.text(filterLines, 14, yPos);
      yPos += 5 + filterLines.length * 5;
    } else {
      doc.text('Filters: All Data', 14, yPos);
      yPos += 10;
    }

    // Section 1: Semester-wise Payment Summary
    if (!studentInfo && semesterWiseData.length > 0) {
      doc.setFontSize(14);
      doc.setTextColor(59, 130, 246);
      doc.text('Semester-wise Payment Summary', 14, yPos);
      doc.setTextColor(0, 0, 0);
      yPos += 6;

      autoTable(doc, {
        startY: yPos,
        head: [['Semester', 'Total Amount', 'Discount', 'Net Amount', 'Payments', 'Students']],
        body: semesterWiseData.map(s => [
          s.semester || 'N/A',
          `TK ${s.total_amount?.toLocaleString() || 0}`,
          `TK ${s.total_discount?.toLocaleString() || 0}`,
          `TK ${s.net_amount?.toLocaleString() || 0}`,
          s.payment_count || 0,
          s.student_count || 0,
        ]),
        headStyles: { fillColor: [59, 130, 246] },
        styles: { fontSize: 9 },
      });
      yPos = doc.lastAutoTable.finalY + 15;
    }

    // Section 2: Current Semester Summary
    if (currentSemesterData.stats && Object.keys(currentSemesterData.stats).length > 0) {
      doc.setFontSize(14);
      doc.setTextColor(16, 185, 129);
      doc.text(summaryTitle, 14, yPos);
      doc.setTextColor(0, 0, 0);
      yPos += 6;

      autoTable(doc, {
        startY: yPos,
        head: [['Metric', 'Value']],
        body: [
          ['Total Amount', `TK ${currentSemesterData.stats.total_amount?.toLocaleString() || 0}`],
          ['Net Amount (After Discounts)', `TK ${currentSemesterData.stats.net_amount?.toLocaleString() || 0}`],
          ['Number of Payments', currentSemesterData.stats.payment_count || 0],
          ['Number of Students', currentSemesterData.stats.student_count || 0],
        ],
        headStyles: { fillColor: [16, 185, 129] },
        styles: { fontSize: 9 },
      });
      yPos = doc.lastAutoTable.finalY + 15;
    }

    // Section 3: Fee Type Breakdown
    if (feeTypeData.length > 0) {
      // Check if we need a new page
      if (yPos > 200) {
        doc.addPage();
        yPos = 22;
      }

      doc.setFontSize(14);
      doc.setTextColor(16, 185, 129);
      doc.text('Payments by Fee Type', 14, yPos);
      doc.setTextColor(0, 0, 0);
      yPos += 6;

      const totalFeeTypeAmount = feeTypeData.reduce((sum, item) => sum + (item.total_amount || 0), 0);
      doc.setFontSize(10);
      doc.text(`Total: TK ${totalFeeTypeAmount.toLocaleString()}`, 14, yPos);
      yPos += 8;

      autoTable(doc, {
        startY: yPos,
        head: [['Fee Type', 'Total Amount', 'Payment Count', 'Percentage']],
        body: feeTypeData.map(item => [
          feeTypeLabel(item.fee_type),
          `TK ${item.total_amount?.toLocaleString() || 0}`,
          item.payment_count || 0,
          `${((item.total_amount / totalFeeTypeAmount) * 100).toFixed(1)}%`,
        ]),
        headStyles: { fillColor: [16, 185, 129] },
        styles: { fontSize: 9 },
      });
      yPos = doc.lastAutoTable.finalY + 15;
    }

    // Generate filename with filters
    const filenameParts = ['payment_report'];
    if (selectedCourse) filenameParts.push(selectedCourse);
    if (studentInfo) filenameParts.push(studentInfo.student_id);
    filenameParts.push(new Date().toISOString().split('T')[0]);

    doc.save(`${filenameParts.join('_')}.pdf`);
    toast.success('Comprehensive report exported successfully');
  };

  const gradeChartData = Object.entries(gradeDistribution.distribution || {}).map(([grade, count]) => ({
    name: grade,
    value: count,
  }));

  return (
    <div className="p-6">
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-3xl font-bold text-gray-800 flex items-center gap-3">
          <BarChart3 className="w-8 h-8 text-blue-600" />
          Reports
        </h1>
        <p className="text-gray-600 mt-2">View payment, attendance and academic reports</p>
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
          Payment Reports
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
      </div>

      {/* Filters and Export */}
      <div className="bg-white rounded-xl shadow-sm p-6 mb-6 border border-gray-100">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Filter className="w-5 h-5 text-gray-500" />
            <h3 className="font-semibold text-gray-700">Filters</h3>
          </div>
          {activeTab === 'payments' && (
            <button
              onClick={exportComprehensiveReportPDF}
              className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-blue-600 to-purple-600 text-white rounded-lg hover:from-blue-700 hover:to-purple-700 transition-all shadow-md"
            >
              <FileText className="w-4 h-4" />
              Export Report PDF
            </button>
          )}
        </div>
        {/* Row 1: Course/Intake/Semester/Student */}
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
        {/* Row 2: Payment type or subject, and date range */}
        {activeTab !== 'results' && (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-4">
            {activeTab === 'payments' ? (
              <SearchableSelect
                label="Payment Type"
                value={selectedPaymentType}
                onChange={setSelectedPaymentType}
                options={PAYMENT_TYPES}
                placeholder="All Payment Types"
              />
            ) : (
              <SearchableSelect
                label="Subject"
                value={selectedSubject}
                onChange={setSelectedSubject}
                options={subjectOptions}
                placeholder="All Subjects"
              />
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
        />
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
                    Semester-wise Payments
                  </h3>
                  {semesterWiseData.length > 0 ? (
                    <ResponsiveContainer width="100%" height={300}>
                      <BarChart data={semesterWiseData}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="semester" />
                        <YAxis />
                        <Tooltip formatter={(value) => `৳${value.toLocaleString()}`} />
                        <Bar dataKey="total_amount" fill="#3B82F6" name="Total Amount" />
                        <Bar dataKey="net_amount" fill="#10B981" name="Net Amount" />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <p className="text-gray-500 text-center py-10">No semester payment data available</p>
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
                    <p className="text-sm text-purple-600 mb-1">Payments</p>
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
                  Payments by Fee Type
                </h3>
                {feeTypeData.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <ResponsiveContainer width="100%" height={300}>
                      <PieChart>
                        <Pie
                          data={feeTypeData.map(item => ({
                            name: feeTypeLabel(item.fee_type),
                            value: item.total_amount
                          }))}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          outerRadius={100}
                          label={({ percent }) => `${(percent * 100).toFixed(0)}%`}
                        >
                          {feeTypeData.map((_, index) => (
                            <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                          ))}
                        </Pie>
                        <Legend />
                        <Tooltip formatter={(value) => `৳${value.toLocaleString()}`} />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="space-y-3">
                      {feeTypeData.map((item, idx) => (
                        <div key={item.fee_type} className="flex items-center justify-between p-3 rounded-lg" style={{ backgroundColor: `${COLORS[idx % COLORS.length]}15` }}>
                          <div className="flex items-center gap-3">
                            <div className="w-3 h-3 rounded-full" style={{ backgroundColor: COLORS[idx % COLORS.length] }}></div>
                            <span className="font-medium">{feeTypeLabel(item.fee_type)}</span>
                          </div>
                          <div className="text-right">
                            <p className="font-bold" style={{ color: COLORS[idx % COLORS.length] }}>৳{item.total_amount?.toLocaleString()}</p>
                            <p className="text-xs text-gray-500">{item.payment_count} payments</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="text-gray-500 text-center py-10">No fee type payment data available</p>
                )}
              </div>

              {!selectedStudent && (
                <StudentPaymentLedger params={paymentParams} filterSummary={filterSummary} refreshKey={refreshKey} />
              )}
            </div>
          )}

          {/* Result Reports */}
          {activeTab === 'results' && (
            <div className="space-y-6">
              {/* Grade Distribution */}
              <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
                <h3 className="text-lg font-semibold text-gray-800 mb-4">Grade Distribution</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {gradeChartData.length > 0 ? (
                    <ResponsiveContainer width="100%" height={300}>
                      <PieChart>
                        <Pie
                          data={gradeChartData}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          outerRadius={100}
                          label={({ name, percent }) => `${name}: ${(percent * 100).toFixed(0)}%`}
                        >
                          {gradeChartData.map((_, index) => (
                            <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                          ))}
                        </Pie>
                        <Legend />
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  ) : (
                    <p className="text-gray-500 text-center py-10">No grade data available</p>
                  )}
                  <div className="grid grid-cols-2 gap-3">
                    {Object.entries(gradeDistribution.distribution || {}).map(([grade, count], idx) => (
                      <div key={grade} className="p-3 rounded-lg" style={{ backgroundColor: `${COLORS[idx % COLORS.length]}20` }}>
                        <p className="text-2xl font-bold" style={{ color: COLORS[idx % COLORS.length] }}>{count}</p>
                        <p className="text-sm text-gray-600">Grade {grade}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Exam Summary */}
              <div className="bg-white rounded-xl shadow-sm p-6 border border-gray-100">
                <h3 className="text-lg font-semibold text-gray-800 mb-4">Exam Summary</h3>
                {examSummaryData.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-gray-200">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Exam</th>
                          <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Type</th>
                          <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Date</th>
                          <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Students</th>
                          <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Avg Marks</th>
                          <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Pass Rate</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-200">
                        {examSummaryData.map((exam) => (
                          <tr key={exam.exam_id} className="hover:bg-gray-50">
                            <td className="px-4 py-3 text-sm font-medium">{exam.exam_name}</td>
                            <td className="px-4 py-3 text-sm capitalize">{exam.exam_type?.replace('_', ' ')}</td>
                            <td className="px-4 py-3 text-sm">{new Date(exam.exam_date).toLocaleDateString()}</td>
                            <td className="px-4 py-3 text-sm">{exam.total_students}</td>
                            <td className="px-4 py-3 text-sm">{exam.average_marks?.toFixed(1)}</td>
                            <td className="px-4 py-3">
                              <span className={`px-2 py-1 text-xs font-medium rounded-full ${
                                exam.pass_rate >= 70 ? 'bg-green-100 text-green-800' :
                                exam.pass_rate >= 50 ? 'bg-yellow-100 text-yellow-800' :
                                'bg-red-100 text-red-800'
                              }`}>
                                {exam.pass_rate?.toFixed(1)}%
                              </span>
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
          )}
        </>
      )}
    </div>
  );
};

export default ReportsPage;
