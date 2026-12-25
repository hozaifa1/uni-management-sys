import { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Search, Edit, Trash2, Eye, Download, FileText, Phone, MapPin } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../services/api';
import { downloadPdf, reportFileName } from '../utils/reportExport';
import { compareBars } from '../utils/trends';
import { useAuth } from '../context/AuthContext';
import { canAddRecords, canEditRecords } from '../utils/roles';
import AddStudentModal from '../components/students/AddStudentModal';
import StudentDetailModal from '../components/students/StudentDetailModal';
import EditStudentModal from '../components/students/EditStudentModal';
import ConfirmDialog from '../components/common/ConfirmDialog';
import LoadingSkeleton from '../components/common/LoadingSkeleton';
import Select from '../components/common/Select';
import { INTAKE_OPTIONS } from '../utils/intakes';

const COURSE_OPTIONS = [
  { value: 'BBA', label: 'BBA' },
  { value: 'MBA', label: 'MBA' },
  { value: 'CSE', label: 'CSE' },
  { value: 'THM', label: 'THM' },
];
const SEMESTER_OPTIONS = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];

const StudentsPage = () => {
  const { user } = useAuth();
  const canAdd = canAddRecords(user);
  const canEdit = canEditRecords(user);
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCourse, setSelectedCourse] = useState('');
  const [selectedIntake, setSelectedIntake] = useState('');
  const [selectedSemester, setSelectedSemester] = useState('');
  const [selectedSession, setSelectedSession] = useState('');
  const [searchParams] = useSearchParams();
  // The Users page links here with ?add=1 to add a student.
  const [showAddModal, setShowAddModal] = useState(canAdd && searchParams.has('add'));
  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 10;
  const [selectedStudentForView, setSelectedStudentForView] = useState(null);
  const [selectedStudentForEdit, setSelectedStudentForEdit] = useState(null);
  const [deleteConfirm, setDeleteConfirm] = useState({ open: false, id: null });

  useEffect(() => {
    fetchStudents();
  }, []);

  const fetchStudents = async () => {
    try {
      setLoading(true);
      const response = await api.get('/accounts/students/', { params: { page_size: 10000 } });
      const all = response.data.results || response.data || [];
      // Switched-off students keep their records; admins find them on Users & Roles.
      setStudents(all.filter((student) => student.user?.is_active !== false));
    } catch (error) {
      console.error('Error fetching students:', error);
    } finally {
      setLoading(false);
    }
  };

  // Client-side filtering
  const filteredStudents = useMemo(() => {
    return students.filter(student => {
      if (selectedCourse && student.course !== selectedCourse) return false;
      if (selectedIntake && student.intake !== selectedIntake) return false;
      if (selectedSemester && student.semester !== selectedSemester) return false;
      if (selectedSession && student.session !== selectedSession) return false;
      if (searchTerm) {
        const search = searchTerm.trim().toLowerCase();
        const fullName = `${student.user?.first_name || ''} ${student.user?.last_name || ''}`.toLowerCase();
        const studentId = (student.student_id || '').toLowerCase();
        const collegeId = (student.user?.username || '').toLowerCase();
        if (![fullName, studentId, collegeId].some(text => text.includes(search))) return false;
      }
      return true;
    });
  }, [students, selectedCourse, selectedIntake, selectedSemester, selectedSession, searchTerm]);

  // Client-side pagination
  const totalPages = Math.ceil(filteredStudents.length / ITEMS_PER_PAGE);
  const paginatedStudents = useMemo(() => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    return filteredStudents.slice(startIndex, startIndex + ITEMS_PER_PAGE);
  }, [filteredStudents, currentPage, ITEMS_PER_PAGE]);

  // Reset to page 1 when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [selectedCourse, selectedIntake, selectedSemester, selectedSession, searchTerm]);

  const handleCourseChange = (value) => {
    setSelectedCourse(value);
    setSelectedIntake(''); // Reset intake when course changes
  };

  const handleResetFilters = () => {
    setSelectedCourse('');
    setSelectedIntake('');
    setSelectedSemester('');
    setSelectedSession('');
    setSearchTerm('');
  };

  const handleDeleteClick = (id) => {
    setDeleteConfirm({ open: true, id });
  };

  const handleDeleteConfirm = async () => {
    try {
      const { data } = await api.delete(`/accounts/students/${deleteConfirm.id}/`);
      if (data?.deactivated) {
        toast.success(
          'Student switched off and hidden from this list. Their payments and other records are kept. You can switch them back on in Users & Roles.',
          { duration: 8000 },
        );
      } else {
        toast.success('Student permanently deleted');
      }
      fetchStudents();
    } catch (error) {
      console.error('Error deleting student:', error);
      console.error('Error response:', error.response?.data);
      console.error('Error status:', error.response?.status);
      const errorMsg = error.response?.data?.error || error.response?.data?.details || 'Failed to delete student';
      toast.error(errorMsg);
    }
  };

  const handleAddSuccess = () => {
    setShowAddModal(false);
    fetchStudents();
  };

  const handleEditSuccess = () => {
    setSelectedStudentForEdit(null);
    fetchStudents();
  };

  const getCourseLabel = (student) => {
    const course = student.course || 'N/A';
    const major = student.major_name ? ` - ${student.major_name}` : '';
    return `${course}${major}`;
  };

  const getCourseSemesterLabel = (student) => {
    const base = getCourseLabel(student);
    return `${base}${student.semester ? ` (Sem ${student.semester})` : ''}`;
  };


  const selectedFilters = [
    selectedCourse,
    selectedIntake && `${selectedIntake} intake`,
    selectedSemester && `${selectedSemester} semester`,
    selectedSession && `${selectedSession} session`,
    searchTerm && `search "${searchTerm}"`,
  ].filter(Boolean).join(', ') || 'All students';

  const studentName = (s) =>
    s.user ? `${s.user.first_name || ''} ${s.user.last_name || ''}`.trim() : 'N/A';

  /** PDF of the listed students: how they are spread, then the table. */
  const exportStudentList = (fileName, title, list, emptyMessage, table) => {
    if (list.length === 0) {
      toast.error(emptyMessage);
      return;
    }
    downloadPdf(reportFileName(fileName), {
      title,
      details: [`Filters: ${selectedFilters}`],
      stats: [
        ['Students', list.length.toLocaleString()],
        ['Courses', new Set(list.map(s => s.course)).size],
        ['Intakes', new Set(list.map(s => `${s.course} ${s.intake}`)).size],
      ],
      sections: [
        { title: 'Students by course', chart: compareBars(list, s => s.course) },
        { title: 'Students by semester', chart: compareBars(list, s => s.semester, { order: SEMESTER_OPTIONS }) },
        { title: 'Students by intake', chart: compareBars(list, s => `${s.course} ${s.intake}`) },
        { title: 'Student list', ...table },
      ],
    });
  };

  const exportStudentsPDF = () =>
    exportStudentList('students_info', 'Student Information', filteredStudents, 'No students to export', {
      head: ['Student ID', 'Name', 'Course (Semester)', 'Intake', 'Phone', 'Email'],
      body: filteredStudents.map(s => [
        s.student_id || 'N/A',
        studentName(s),
        getCourseSemesterLabel(s),
        s.intake || 'N/A',
        s.user?.phone_number || 'N/A',
        s.user?.email || 'N/A',
      ]),
      fontSize: 7,
    });

  const exportPhonesPDF = () => {
    const list = filteredStudents.filter(s => s.user?.phone_number);
    exportStudentList('students_phones', 'Student Phone Directory', list, 'No students with phone numbers', {
      head: ['Student ID', 'Name', 'Course', 'Phone Number'],
      body: list.map(s => [
        s.student_id || 'N/A', studentName(s), getCourseSemesterLabel(s), s.user.phone_number,
      ]),
    });
  };

  const exportAddressesPDF = () => {
    const list = filteredStudents.filter(s => s.present_address || s.user?.address);
    exportStudentList('students_addresses', 'Student Address Directory', list, 'No students with addresses', {
      head: ['Student ID', 'Name', 'Course', 'Present Address'],
      body: list.map(s => [
        s.student_id || 'N/A', studentName(s), getCourseSemesterLabel(s), s.present_address || s.user.address,
      ]),
      columnStyles: { 3: { cellWidth: 80 } },
    });
  };

  if (loading && students.length === 0) {
    return (
      <div className="p-6">
        <div className="mb-6">
          <div className="h-8 bg-gray-200 rounded w-1/4 mb-2 animate-pulse"></div>
          <div className="h-4 bg-gray-200 rounded w-1/3 animate-pulse"></div>
        </div>
        <LoadingSkeleton type="table" rows={8} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Students</h1>
          <p className="text-gray-600 mt-1">Manage student records and information</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button
            onClick={exportStudentsPDF}
            className="flex items-center gap-2 px-3 py-2 border border-blue-300 text-blue-700 bg-blue-50 rounded-lg hover:bg-blue-100 transition-colors"
            title="Export all student info"
          >
            <FileText className="w-4 h-4" />
            All Info
          </button>
          <button
            onClick={exportPhonesPDF}
            className="flex items-center gap-2 px-3 py-2 border border-green-300 text-green-700 bg-green-50 rounded-lg hover:bg-green-100 transition-colors"
            title="Export phone numbers"
          >
            <Phone className="w-4 h-4" />
            Phones
          </button>
          <button
            onClick={exportAddressesPDF}
            className="flex items-center gap-2 px-3 py-2 border border-orange-300 text-orange-700 bg-orange-50 rounded-lg hover:bg-orange-100 transition-colors"
            title="Export addresses"
          >
            <MapPin className="w-4 h-4" />
            Addresses
          </button>
          {canAdd && (
            <button
              onClick={() => setShowAddModal(true)}
              className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-blue-600 to-purple-600 text-white rounded-lg hover:from-blue-700 hover:to-purple-700 transition-all shadow-md"
            >
              <Plus className="w-5 h-5" />
              Add Student
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl shadow-sm p-4 border border-gray-100">
        <div className="grid grid-cols-1 md:grid-cols-7 gap-4">
          {/* Search */}
          <div className="md:col-span-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
              <input
                type="text"
                placeholder="Search by name or College ID..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* Course Filter */}
          <div>
            <Select
              value={selectedCourse}
              onChange={(e) => handleCourseChange(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">All Courses</option>
              {COURSE_OPTIONS.map((course) => (
                <option key={course.value} value={course.value}>
                  {course.label}
                </option>
              ))}
            </Select>
          </div>

          {/* Intake Filter */}
          <div>
            <Select
              value={selectedIntake}
              onChange={(e) => setSelectedIntake(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">All Intakes</option>
              {(selectedCourse ? INTAKE_OPTIONS[selectedCourse] || [] : Object.values(INTAKE_OPTIONS).flat().filter((v, i, a) => a.indexOf(v) === i)).map((intake) => (
                <option key={intake} value={intake}>
                  {intake}
                </option>
              ))}
            </Select>
          </div>

          {/* Semester Filter */}
          <div>
            <Select
              value={selectedSemester}
              onChange={(e) => setSelectedSemester(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">All Semesters</option>
              {SEMESTER_OPTIONS.map((sem) => (
                <option key={sem} value={sem}>
                  {sem}
                </option>
              ))}
            </Select>
          </div>

          {/* Session Filter */}
          <div>
            <input
              type="text"
              placeholder="Session (e.g. 2024-2025)"
              value={selectedSession}
              onChange={(e) => setSelectedSession(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* Reset Filters */}
          <div className="flex items-end">
            <button
              type="button"
              onClick={handleResetFilters}
              className="flex items-center justify-center w-full px-4 py-2 border border-red-200 text-red-700 bg-red-50 rounded-lg hover:bg-red-100 focus:ring-2 focus:ring-red-500 transition-colors"
            >
              Reset Filters
            </button>
          </div>
        </div>
      </div>

      {/* Students Table */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Student
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Student ID
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Course / Intake / Semester
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Session
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Phone
                </th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {paginatedStudents.length > 0 ? (
                paginatedStudents.map((student) => (
                  <tr key={student.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center">
                        <div className="flex-shrink-0 h-10 w-10">
                          {student.photo ? (
                            <img
                              className="h-10 w-10 rounded-full object-cover"
                              src={student.photo}
                              alt=""
                            />
                          ) : (
                            <div className="h-10 w-10 rounded-full bg-gradient-to-br from-blue-500 to-purple-500 flex items-center justify-center text-white font-medium">
                              {student.user?.first_name?.[0] || student.user?.username?.[0] || 'S'}
                            </div>
                          )}
                        </div>
                        <div className="ml-4">
                          <div className="text-sm font-medium text-gray-900">
                            {student.user?.first_name && student.user?.last_name
                              ? `${student.user.first_name} ${student.user.last_name}`
                              : student.user?.username || 'N/A'}
                          </div>
                          <div className="text-sm text-gray-500">{student.user?.email || ''}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className="text-sm font-mono text-gray-900">{student.student_id}</span>
                      <div className="text-xs text-gray-500">College ID: {student.user?.username}</div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div>
                        <span className="px-2 py-1 text-xs font-medium bg-blue-100 text-blue-800 rounded-full">
                          {student.course || 'N/A'}
                        </span>
                        {student.intake && (
                          <span className="ml-1 text-xs text-gray-500">({student.intake} Intake)</span>
                        )}
                        {(student.semester || student.major_name) && (
                          <div className="mt-1 text-xs text-gray-500">
                            {student.semester ? `Sem ${student.semester}` : ''}{student.major_name ? `${student.semester ? ' • ' : ''}${student.major_name}` : ''}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                      {student.session || 'N/A'}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                      {student.user?.phone_number || 'N/A'}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => setSelectedStudentForView(student)}
                          className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                          title="View"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {canEdit && (
                          <>
                            <button
                              onClick={() => setSelectedStudentForEdit(student)}
                              className="p-2 text-green-600 hover:bg-green-50 rounded-lg transition-colors"
                              title="Edit"
                            >
                              <Edit className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => handleDeleteClick(student.id)}
                              className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                              title="Delete"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="6" className="px-6 py-12 text-center text-gray-500">
                    No students found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {filteredStudents.length > 0 && (
          <div className="bg-gray-50 px-6 py-4 flex items-center justify-between border-t border-gray-200">
            <div className="text-sm text-gray-700">
              Showing {((currentPage - 1) * ITEMS_PER_PAGE) + 1} - {Math.min(currentPage * ITEMS_PER_PAGE, filteredStudents.length)} of {filteredStudents.length} students
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Previous
              </button>
              <button
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage >= totalPages}
                className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Add Student Modal */}
      {showAddModal && (
        <AddStudentModal
          onClose={() => setShowAddModal(false)}
          onSuccess={handleAddSuccess}
        />
      )}

      {/* View Student Modal */}
      {selectedStudentForView && (
        <StudentDetailModal
          student={selectedStudentForView}
          onClose={() => setSelectedStudentForView(null)}
        />
      )}

      {/* Edit Student Modal */}
      {selectedStudentForEdit && (
        <EditStudentModal
          student={selectedStudentForEdit}
          onClose={() => setSelectedStudentForEdit(null)}
          onSuccess={handleEditSuccess}
        />
      )}

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={deleteConfirm.open}
        onClose={() => setDeleteConfirm({ open: false, id: null })}
        onConfirm={handleDeleteConfirm}
        title="Delete Student"
        message="A student with no payments, results, attendance or other records is permanently deleted, which cannot be undone. Otherwise their records are kept: their login is switched off and they are hidden from this list."
        confirmText="Delete"
        type="danger"
      />
    </div>
  );
};

export default StudentsPage;

