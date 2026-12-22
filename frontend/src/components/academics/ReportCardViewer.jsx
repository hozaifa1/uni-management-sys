import { useState, useEffect, useMemo } from 'react';
import { Download, FileText, Mail, RotateCcw, MessageCircle, Users, ChevronDown, ChevronUp } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import Select from '../common/Select';
import { withNewIntakes } from '../../utils/intakes';

const EXAM_TYPE_OPTIONS = [
  { value: 'incourse_1st', label: '1st Incourse' },
  { value: 'incourse_2nd', label: '2nd Incourse' },
  { value: 'final', label: 'Final Exam' },
];

const ReportCardViewer = () => {
  const [results, setResults] = useState([]);
  const [students, setStudents] = useState([]);
  const [selectedStudent, setSelectedStudent] = useState('');
  const [selectedCourse, setSelectedCourse] = useState('');
  const [selectedIntake, setSelectedIntake] = useState('');
  const [selectedSemester, setSelectedSemester] = useState('');
  const [selectedExamType, setSelectedExamType] = useState('');
  const [loading, setLoading] = useState(false);
  const [dataLoading, setDataLoading] = useState(true);
  const [error, setError] = useState('');
  const [bulkLoading, setBulkLoading] = useState(false);
  const [bulkResult, setBulkResult] = useState(null);
  const [isExpanded, setIsExpanded] = useState(false);

  useEffect(() => {
    const loadData = async () => {
      try {
        setDataLoading(true);
        const [studentsRes, resultsRes] = await Promise.all([
          api.get('/accounts/students/'),
          api.get('/academics/results/')
        ]);
        setStudents(studentsRes.data.results || studentsRes.data || []);
        setResults(resultsRes.data.results || resultsRes.data || []);
      } catch (err) {
        console.error('Error loading data:', err);
        setError('Failed to load data');
      } finally {
        setDataLoading(false);
      }
    };
    loadData();
  }, []);

  // Extract unique values from results that actually have data
  const availableOptions = useMemo(() => {
    const studentIdsWithResults = new Set(results.map(r => r.student));
    
    // Get students that have results
    const studentsWithResults = students.filter(s => studentIdsWithResults.has(s.id));
    
    // Extract unique courses/intakes/semesters/sessions from students with results
    const courses = [...new Set(studentsWithResults.map(s => s.course).filter(Boolean))];
    const intakes = [...new Set(studentsWithResults.map(s => s.intake).filter(Boolean))];
    const semesters = [...new Set(studentsWithResults.map(s => s.semester).filter(Boolean))];
    const sessions = [...new Set(studentsWithResults.map(s => s.session).filter(Boolean))];
    
    return {
      courses,
      intakes,
      semesters,
      sessions,
      studentsWithResults,
      studentIdsWithResults
    };
  }, [results, students]);

  // Filter options based on current selections
  const filteredOptions = useMemo(() => {
    let filteredStudents = availableOptions.studentsWithResults;
    
    // Filter students by selected course/intake/semester/session
    if (selectedCourse) {
      filteredStudents = filteredStudents.filter(s => s.course === selectedCourse);
    }
    if (selectedIntake) {
      filteredStudents = filteredStudents.filter(s => s.intake === selectedIntake);
    }
    if (selectedSemester) {
      filteredStudents = filteredStudents.filter(s => s.semester === selectedSemester);
    }
    // Get available intakes based on selected course
    let availableIntakes = availableOptions.intakes;
    if (selectedCourse) {
      availableIntakes = [...new Set(
        availableOptions.studentsWithResults
          .filter(s => s.course === selectedCourse)
          .map(s => s.intake)
          .filter(Boolean)
      )];
    }
    
    // Get available semesters based on selected course and intake
    let availableSemesters = availableOptions.semesters;
    if (selectedCourse || selectedIntake) {
      availableSemesters = [...new Set(
        availableOptions.studentsWithResults
          .filter(s => (!selectedCourse || s.course === selectedCourse) && 
                       (!selectedIntake || s.intake === selectedIntake))
          .map(s => s.semester)
          .filter(Boolean)
      )];
    }
    
    // Get available sessions based on selected course, intake, semester
    let availableSessions = availableOptions.sessions;
    if (selectedCourse || selectedIntake || selectedSemester) {
      availableSessions = [...new Set(
        availableOptions.studentsWithResults
          .filter(s => (!selectedCourse || s.course === selectedCourse) && 
                       (!selectedIntake || s.intake === selectedIntake) &&
                       (!selectedSemester || s.semester === selectedSemester))
          .map(s => s.session)
          .filter(Boolean)
      )];
    }

    // Get available exam types based on results (only show types that have results)
    let relevantResults = results;
    if (selectedCourse || selectedSemester || selectedIntake) {
      relevantResults = results.filter(r => {
        const student = students.find(s => s.id === r.student);
        if (!student) return false;
        if (selectedCourse && student.course !== selectedCourse) return false;
        if (selectedSemester && student.semester !== selectedSemester) return false;
        if (selectedIntake && student.intake !== selectedIntake) return false;
        return true;
      });
    }
    const availableExamTypes = [...new Set(relevantResults.map(r => r.exam_type).filter(Boolean))];
    
    return {
      students: filteredStudents,
      intakes: withNewIntakes(availableIntakes, selectedCourse),
      semesters: availableSemesters,
      sessions: availableSessions,
      examTypes: availableExamTypes
    };
  }, [availableOptions, selectedCourse, selectedIntake, selectedSemester, selectedStudent, results, students]);

  const handleCourseChange = (value) => {
    setSelectedCourse(value);
    setSelectedIntake('');
    setSelectedSemester('');
    setSelectedExamType('');
    setSelectedStudent('');
  };

  const handleIntakeChange = (value) => {
    setSelectedIntake(value);
    setSelectedStudent('');
  };

  const handleSemesterChange = (value) => {
    setSelectedSemester(value);
    setSelectedExamType('');
    setSelectedStudent('');
  };


  // Handle student selection - back-propagate course/intake/semester/session
  const handleStudentChange = (studentId) => {
    setSelectedStudent(studentId);
    if (studentId) {
      const student = students.find(s => s.id === parseInt(studentId) || s.id === studentId);
      if (student) {
        if (student.course) setSelectedCourse(student.course);
        if (student.intake) setSelectedIntake(student.intake);
        if (student.semester) setSelectedSemester(student.semester);
      }
    }
  };

  const handleDownload = async () => {
    if (!selectedStudent) {
      setError('Please select a student');
      return;
    }

    setLoading(true);
    setError('');

    try {
      let url = `/academics/results/generate_report_card/?student_id=${selectedStudent}`;
      if (selectedExamType) {
        url += `&exam_type=${selectedExamType}`;
      }
      const response = await api.get(url, { responseType: 'blob' });

      const student = students.find(s => s.id === parseInt(selectedStudent) || s.id === selectedStudent);
      const studentName = student?.student_id || selectedStudent;
      const examTypeLabel = selectedExamType ? EXAM_TYPE_OPTIONS.find(o => o.value === selectedExamType)?.label || selectedExamType : 'all';
      
      const blobUrl = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = blobUrl;
      link.setAttribute('download', `report_card_${studentName}_${student?.semester || 'all'}_sem_${examTypeLabel}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.parentNode.removeChild(link);
      toast.success('Report card downloaded successfully!');
    } catch (error) {
      console.error('Error downloading report card:', error);
      const errorMsg = 'Failed to download report card. Please ensure the student has results.';
      setError(errorMsg);
      toast.error(errorMsg);
    } finally {
      setLoading(false);
    }
  };

  const handleSendEmail = async () => {
    if (!selectedStudent) {
      setError('Please select a student');
      return;
    }

    const student = filteredOptions.students.find(
      (s) => s.id === parseInt(selectedStudent) || s.id === selectedStudent
    );

    if (!student || !student.user?.email) {
      const errorMsg = 'Selected student does not have an email address on file.';
      setError(errorMsg);
      toast.error(errorMsg);
      return;
    }

    const studentName = student.user?.first_name
      ? `${student.user.first_name} ${student.user.last_name || ''}`.trim()
      : student.student_id;
    const body = encodeURIComponent(
      `Dear ${studentName},\n\nYour semester report card is ready. Please log in to the portal to view your results.\n\nCourse: ${student.course || 'N/A'}\nIntake: ${student.intake || 'N/A'}\nSemester: ${student.semester || 'N/A'}\nSession: ${student.session || 'N/A'}\n\nBest regards,\nIGMIS Administration`
    );
    const subject = encodeURIComponent(`Semester ${student.semester || ''} Report Card`);

    // Open mailto in new tab
    const mailtoUrl = `mailto:${student.user.email}?subject=${subject}&body=${body}`;
    window.open(mailtoUrl, '_blank');
    toast.success(`Opening email client for ${student.user.email}`);
  };

  const handleSendWhatsApp = () => {
    if (!selectedStudent) {
      setError('Please select a student');
      return;
    }

    const student = filteredOptions.students.find(
      (s) => s.id === parseInt(selectedStudent) || s.id === selectedStudent
    );

    if (!student || !student.user?.phone_number) {
      const errorMsg = 'Selected student does not have a phone number on file.';
      setError(errorMsg);
      toast.error(errorMsg);
      return;
    }

    const studentName = student.user?.first_name
      ? `${student.user.first_name} ${student.user.last_name || ''}`.trim()
      : student.student_id;
    
    // Format phone number (remove spaces, add country code if needed)
    let phoneNumber = student.user.phone_number.replace(/\s+/g, '').replace(/-/g, '');
    if (!phoneNumber.startsWith('+')) {
      phoneNumber = '+880' + phoneNumber.replace(/^0/, ''); // Bangladesh country code
    }
    
    const message = encodeURIComponent(
      `Dear ${studentName},\n\nYour semester report card is ready.\n\nCourse: ${student.course || 'N/A'}\nIntake: ${student.intake || 'N/A'}\nSemester: ${student.semester || 'N/A'}\n\nPlease log in to the portal to view your detailed results.\n\nBest regards,\nIGMIS Administration`
    );

    window.open(`https://wa.me/${phoneNumber.replace('+', '')}?text=${message}`, '_blank');
    toast.success(`Opening WhatsApp for ${student.user.phone_number}`);
  };

  const handleResetFilters = () => {
    setSelectedCourse('');
    setSelectedIntake('');
    setSelectedSemester('');
    setSelectedExamType('');
    setSelectedStudent('');
    setError('');
  };

  return (
    <div className="bg-white rounded-lg shadow-md">
      {/* Collapsible Header */}
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full p-6 flex items-center justify-between hover:bg-gray-50 transition-colors rounded-lg"
      >
        <div className="flex items-center">
          <FileText className="w-6 h-6 text-blue-600 mr-2" />
          <h2 className="text-2xl font-bold text-gray-800">Report Card Viewer</h2>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-500">
            {isExpanded ? 'Click to collapse' : 'Click to expand'}
          </span>
          {isExpanded ? (
            <ChevronUp className="w-5 h-5 text-gray-500" />
          ) : (
            <ChevronDown className="w-5 h-5 text-gray-500" />
          )}
        </div>
      </button>

      {/* Collapsible Content */}
      {isExpanded && (
        <div className="px-6 pb-6">
          {error && (
            <div className="mb-4 p-4 bg-red-50 border border-red-200 text-red-700 rounded-md">
              {error}
            </div>
          )}

          {dataLoading ? (
            <div className="flex items-center justify-center py-8">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
              <span className="ml-3 text-gray-600">Loading data...</span>
            </div>
          ) : (
            <>
              {/* Row 1: Course/Intake/Semester/Session Filters */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-4">
                {/* Course Filter */}
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">Course</label>
                  <Select
                    value={selectedCourse}
                    onChange={(e) => handleCourseChange(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="">All Courses ({availableOptions.courses.length})</option>
                    {availableOptions.courses.map((course) => (
                      <option key={course} value={course}>
                        {course}
                      </option>
                    ))}
                  </Select>
                </div>

                {/* Intake Filter */}
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">Intake</label>
                  <Select
                    value={selectedIntake}
                    onChange={(e) => handleIntakeChange(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="">All Intakes ({filteredOptions.intakes.length})</option>
                    {filteredOptions.intakes.map((intake) => (
                      <option key={intake} value={intake}>
                        {intake}
                      </option>
                    ))}
                  </Select>
                </div>

                {/* Semester Filter */}
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">Semester</label>
                  <Select
                    value={selectedSemester}
                    onChange={(e) => handleSemesterChange(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="">All Semesters ({filteredOptions.semesters.length})</option>
                    {filteredOptions.semesters.map((sem) => (
                      <option key={sem} value={sem}>
                        {sem}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              {/* Row 2: Exam Type and Student Selection */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                {/* Exam Type Filter */}
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">Exam Type</label>
                  <Select
                    value={selectedExamType}
                    onChange={(e) => setSelectedExamType(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="">All Exam Types ({filteredOptions.examTypes.length})</option>
                    {EXAM_TYPE_OPTIONS.filter(opt => filteredOptions.examTypes.includes(opt.value)).map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </Select>
                </div>

                {/* Student Selection */}
                <div>
                  <label className="block text-xs font-medium text-gray-500 mb-1">
                    Student ({filteredOptions.students.length} with results)
                  </label>
                  <Select
                    value={selectedStudent}
                    onChange={(e) => handleStudentChange(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="">Choose a student...</option>
                    {filteredOptions.students.map((student) => (
                      <option key={student.id} value={student.id}>
                        {student.student_id} - {student.user?.first_name} {student.user?.last_name} ({student.course} - {student.semester} Sem)
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              {/* Reset Filters Row */}
              <div className="flex justify-end mb-6">
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="flex items-center px-4 py-2 border border-red-200 text-red-700 bg-red-50 rounded-md hover:bg-red-100 focus:ring-2 focus:ring-red-500"
                >
                  <RotateCcw className="w-4 h-4 mr-2" />
                  Reset Filters
                </button>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap gap-4">
                <button
                  onClick={handleDownload}
                  disabled={!selectedStudent || loading}
                  className="flex items-center px-6 py-3 bg-green-600 text-white rounded-md hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-green-500 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors"
                >
                  <Download className="w-5 h-5 mr-2" />
                  {loading ? 'Downloading...' : 'Download PDF'}
                </button>

                <button
                  onClick={handleSendEmail}
                  disabled={!selectedStudent || loading}
                  className="flex items-center px-6 py-3 bg-blue-600 text-white rounded-md hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors"
                >
                  <Mail className="w-5 h-5 mr-2" />
                  Send to Email
                </button>

                <button
                  onClick={handleSendWhatsApp}
                  disabled={!selectedStudent || loading}
                  className="flex items-center px-6 py-3 bg-green-500 text-white rounded-md hover:bg-green-600 focus:outline-none focus:ring-2 focus:ring-green-400 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors"
                >
                  <MessageCircle className="w-5 h-5 mr-2" />
                  Send via WhatsApp
                </button>
              </div>

              {/* Bulk Report Card Generation */}
              <div className="mt-6 p-4 bg-purple-50 border border-purple-200 rounded-lg">
                <div className="flex items-center gap-2 mb-3">
                  <Users className="w-5 h-5 text-purple-600" />
                  <h3 className="font-semibold text-purple-800">Bulk Report Card Generation</h3>
                </div>
                <p className="text-sm text-purple-700 mb-4">
                  Generate semester report cards for all students matching the selected filters (course, semester).
                </p>
                <button
                  onClick={async () => {
                    if (!selectedCourse && !selectedSemester) {
                      toast.error('Please select at least a course or semester to filter students');
                      return;
                    }
                    setBulkLoading(true);
                    setBulkResult(null);
                    try {
                      const params = {};
                      if (selectedCourse) params.course = selectedCourse;
                      if (selectedSemester) params.semester = selectedSemester;
                      
                      const response = await api.get('/academics/results/generate_bulk_report_cards/', { params });
                      setBulkResult(response.data);
                      toast.success(response.data.message || `Generated ${response.data.count} report cards`);
                    } catch (error) {
                      console.error('Error generating bulk report cards:', error);
                      const errorMsg = error.response?.data?.error || 'Failed to generate bulk report cards';
                      toast.error(errorMsg);
                    } finally {
                      setBulkLoading(false);
                    }
                  }}
                  disabled={bulkLoading || (!selectedCourse && !selectedSemester)}
                  className="flex items-center px-4 py-2 bg-purple-600 text-white rounded-md hover:bg-purple-700 focus:outline-none focus:ring-2 focus:ring-purple-500 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors"
                >
                  <Users className="w-4 h-4 mr-2" />
                  {bulkLoading ? 'Generating...' : 'Generate Bulk Report Cards'}
                </button>
                {bulkResult && (
                  <div className="mt-3 p-3 bg-green-100 border border-green-300 rounded-md">
                    <p className="text-sm text-green-800">
                      ✓ {bulkResult.message || `Successfully generated ${bulkResult.count} report cards`}
                    </p>
                  </div>
                )}
              </div>

              {/* Info Box */}
              <div className="mt-6 p-4 bg-blue-50 border border-blue-200 rounded-md">
                <p className="text-sm text-blue-800">
                  <strong>Note:</strong> Only students with existing results are shown. Select a student to download or email their semester report card (includes all exam results).
                </p>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};

export default ReportCardViewer;

