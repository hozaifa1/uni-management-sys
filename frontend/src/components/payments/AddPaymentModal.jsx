import { useState } from 'react';
import { X, Search, DollarSign } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../services/api';
import { FEE_TYPES, feeTypeLabel } from '../../utils/feeTypes';
import Select from '../common/Select';

// These two have their own amount boxes on the form.
const DUES_FEE_TYPES = ['semester_fee', 'tuition'];
const OTHER_FEE_TYPES = FEE_TYPES.filter(({ value }) => !DUES_FEE_TYPES.includes(value));

const PAYMENT_METHOD_OPTIONS = [
  { value: 'cash', label: 'Cash' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'online', label: 'Online Payment' },
];

const REGULARITY_OPTIONS = [
  { value: 'regular', label: 'Regular' },
  { value: 'irregular', label: 'Irregular' },
];

const AddPaymentModal = ({ onClose, onSuccess, students = [], summaries = [] }) => {
  const [formData, setFormData] = useState({
    student: '',
    semester_fee: '',
    tuition: '',
    fee_type: '',
    amount_paid: '',
    discount_amount: '0',
    late_fine: '0',
    semester: '',
    payment_date: new Date().toISOString().split('T')[0],
    payment_method: 'cash',
    payment_regularity: 'regular',
    transaction_id: '',
    remarks: '',
  });
  const [loading, setLoading] = useState(false);
  const [studentSearch, setStudentSearch] = useState('');
  const [showStudentDropdown, setShowStudentDropdown] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState(null);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleStudentSelect = (student) => {
    setSelectedStudent(student);
    setFormData((prev) => ({ ...prev, student: student.id }));
    setStudentSearch(getStudentDisplayName(student));
    setShowStudentDropdown(false);
  };

  const getStudentDisplayName = (student) => {
    if (!student) return '';
    const name = student.user?.first_name && student.user?.last_name
      ? `${student.user.first_name} ${student.user.last_name}`
      : student.user?.username || 'N/A';
    return `${name} (${student.student_id || 'N/A'})`;
  };

  const filteredStudents = students.filter((student) => {
    const searchLower = studentSearch.toLowerCase();
    const fullName = `${student.user?.first_name || ''} ${student.user?.last_name || ''}`.toLowerCase();
    const studentId = (student.student_id || '').toLowerCase();
    const username = (student.user?.username || '').toLowerCase();
    
    return fullName.includes(searchLower) || 
           studentId.includes(searchLower) || 
           username.includes(searchLower);
  });

  // One entry per fee with an amount, so reports by fee type stay correct.
  const entries = [
    { fee_type: 'semester_fee', amount_paid: Number(formData.semester_fee) || 0 },
    { fee_type: 'tuition', amount_paid: Number(formData.tuition) || 0 },
    { fee_type: formData.fee_type || null, amount_paid: Number(formData.amount_paid) || 0 },
  ].filter((entry) => entry.amount_paid !== 0);
  const totalAmount = entries.reduce((sum, entry) => sum + entry.amount_paid, 0);
  const discount = Number(formData.discount_amount) || 0;
  const finalAmount = Math.max(totalAmount - discount, 0);

  // Semester and tuition fees go to the Received figure of a Dues record.
  const countsTowardDues = (entry) => DUES_FEE_TYPES.includes(entry.fee_type);
  const hasDuesFee = entries.some(countsTowardDues);
  const noDuesRecord = hasDuesFee && formData.student && formData.semester &&
    !summaries.some((s) => s.student === formData.student && s.semester === formData.semester);

  const validateForm = () => {
    const errors = [];
    if (!formData.student) errors.push('Please select a student');
    if (entries.some((entry) => entry.amount_paid < 0)) {
      errors.push('Amounts must be greater than 0');
    }
    if (formData.fee_type && !Number(formData.amount_paid)) {
      errors.push(`Enter the amount for ${feeTypeLabel(formData.fee_type)}`);
    } else if (entries.length === 0) {
      errors.push('Enter at least one fee amount');
    }
    if (hasDuesFee && !formData.semester) {
      errors.push('Select the semester this fee is for');
    }
    if (!formData.payment_date) errors.push('Received date is required');
    if (!formData.payment_method) errors.push('Payment method is required');
    
    if (discount < 0) errors.push('Discount cannot be negative');
    if (discount > totalAmount) {
      errors.push('Discount cannot exceed the total amount');
    }

    return errors;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    const validationErrors = validateForm();
    if (validationErrors.length > 0) {
      validationErrors.forEach(err => toast.error(err));
      return;
    }

    setLoading(true);

    try {
      let discountLeft = discount;
      const payload = entries.map((entry, index) => {
        const entryDiscount = Math.min(discountLeft, entry.amount_paid);
        discountLeft -= entryDiscount;
        return {
          ...entry,
          counts_toward_dues: countsTowardDues(entry),
          student: formData.student,
          discount_amount: entryDiscount,
          late_fine: index === 0 ? formData.late_fine || 0 : 0,
          semester: formData.semester || null,
          payment_date: formData.payment_date,
          payment_method: formData.payment_method,
          payment_regularity: formData.payment_regularity || 'regular',
          transaction_id: formData.transaction_id || null,
          remarks: formData.remarks || null,
        };
      });

      await api.post('/payments/payments/', payload);
      toast.success(entries.length > 1 ? `${entries.length} fees added successfully!` : 'Fee added successfully!');
      onSuccess();
    } catch (error) {
      console.error('Error adding payment:', error);
      // A list of entries gets a list of errors back, one per entry.
      const data = error.response?.data;
      const errorData = Array.isArray(data) ? Object.assign({}, ...data) : data;
      if (errorData && typeof errorData === 'object') {
        Object.entries(errorData).forEach(([field, messages]) => {
          // The server adds a raw copy of the same messages under `error`.
          if (field === 'error' && Object.keys(errorData).length > 1) return;
          const fieldName = field.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
          if (Array.isArray(messages)) {
            messages.forEach(msg => toast.error(`${fieldName}: ${msg}`));
          } else {
            toast.error(`${fieldName}: ${messages}`);
          }
        });
      } else {
        toast.error(error.response?.data?.detail || 'Failed to add fee. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col">
        {/* Header - Fixed at top */}
        <div className="flex-shrink-0 flex items-center justify-between p-6 border-b border-gray-200">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-green-100 rounded-lg">
              <DollarSign className="w-6 h-6 text-green-600" />
            </div>
            <h2 className="text-2xl font-bold text-gray-900">Add New Fee</h2>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
          >
            <X className="w-6 h-6 text-gray-600" />
          </button>
        </div>

        {/* Form - Scrollable middle section */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Student Search */}
          <div className="relative">
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Student <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
              <input
                type="text"
                placeholder="Search student by name or ID..."
                value={studentSearch}
                onChange={(e) => {
                  setStudentSearch(e.target.value);
                  setShowStudentDropdown(true);
                }}
                onFocus={() => setShowStudentDropdown(true)}
                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>
            
            {showStudentDropdown && studentSearch && (
              <div className="absolute z-10 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-60 overflow-y-auto">
                {filteredStudents.length > 0 ? (
                  filteredStudents.slice(0, 10).map((student) => (
                    <button
                      key={student.id}
                      type="button"
                      onClick={() => handleStudentSelect(student)}
                      className="w-full px-4 py-2 text-left hover:bg-blue-50 flex items-center gap-3"
                    >
                      <div className="h-8 w-8 rounded-full bg-gradient-to-br from-blue-500 to-purple-500 flex items-center justify-center text-white text-sm font-medium">
                        {student.user?.first_name?.[0] || student.user?.username?.[0] || 'S'}
                      </div>
                      <div>
                        <div className="font-medium text-gray-900">
                          {student.user?.first_name} {student.user?.last_name}
                        </div>
                        <div className="text-sm text-gray-500">
                          {student.student_id} • {student.course} • {student.semester} Sem
                        </div>
                      </div>
                    </button>
                  ))
                ) : (
                  <div className="px-4 py-3 text-gray-500">No students found</div>
                )}
              </div>
            )}
          </div>

          {/* Selected Student Info */}
          {selectedStudent && (
            <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg space-y-2">
              <p className="text-sm text-blue-800">
                <strong>Selected:</strong> {getStudentDisplayName(selectedStudent)} •
                {' '}{selectedStudent.course} • {selectedStudent.intake_batch || selectedStudent.intake} Intake • {selectedStudent.semester} Semester
              </p>
              {(selectedStudent.total_program_fee || selectedStudent.monthly_tuition_fee || selectedStudent.semester_fee) ? (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs text-blue-900">
                  <div><span className="font-medium">Program fee:</span> ৳{Number(selectedStudent.total_program_fee || 0).toLocaleString()}</div>
                  <div><span className="font-medium">Monthly:</span> ৳{Number(selectedStudent.monthly_tuition_fee || 0).toLocaleString()}</div>
                  <div><span className="font-medium">Semester:</span> ৳{Number(selectedStudent.semester_fee || 0).toLocaleString()}</div>
                  <div><span className="font-medium">Waiver:</span> ৳{Number(selectedStudent.fee_waiver || 0).toLocaleString()}</div>
                </div>
              ) : null}
            </div>
          )}

          {/* Semester Fee and Monthly Tuition Fee */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[['semester_fee', 'Semester Fee'], ['tuition', 'Monthly Tuition Fee']].map(([name, label]) => (
              <div key={name}>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {label}
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500">৳</span>
                  <input
                    type="number"
                    name={name}
                    value={formData[name]}
                    onChange={handleChange}
                    min="0"
                    step="1"
                    className="w-full pl-8 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    placeholder="0"
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Any other fee */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Other Fee Type
              </label>
              <Select
                name="fee_type"
                value={formData.fee_type}
                onChange={handleChange}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              >
                <option value="">Select Fee Type</option>
                {OTHER_FEE_TYPES.map((type) => (
                  <option key={type.value} value={type.value}>
                    {type.label}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Other Fee Amount
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500">৳</span>
                <input
                  type="number"
                  name="amount_paid"
                  value={formData.amount_paid}
                  onChange={handleChange}
                  min="0"
                  step="1"
                  className="w-full pl-8 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="0"
                />
              </div>
            </div>
          </div>

          {/* Semester and Regularity */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Semester {hasDuesFee && <span className="text-red-500">*</span>}
              </label>
              <Select
                name="semester"
                value={formData.semester}
                onChange={handleChange}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              >
                <option value="">— None —</option>
                {['1st Sem','2nd Sem','3rd Sem','4th Sem','5th Sem','6th Sem','7th Sem','8th Sem'].map(s => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </Select>
              {noDuesRecord && (
                <p className="mt-1 text-xs text-amber-700">
                  This student has no {formData.semester} record in Dues & Receivables, so this fee will not show there.
                </p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Regularity
              </label>
              <Select
                name="payment_regularity"
                value={formData.payment_regularity}
                onChange={handleChange}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              >
                {REGULARITY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {/* Discount and Late Fine */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Discount
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500">৳</span>
                <input
                  type="number"
                  name="discount_amount"
                  value={formData.discount_amount}
                  onChange={handleChange}
                  min="0"
                  step="1"
                  className="w-full pl-8 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="0"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Late Fine</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500">৳</span>
                <input
                  type="number"
                  name="late_fine"
                  value={formData.late_fine}
                  onChange={handleChange}
                  min="0"
                  className="w-full pl-8 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="0"
                />
              </div>
            </div>
          </div>

          {/* Final Amount Display */}
          <div className="p-4 bg-green-50 border border-green-200 rounded-lg">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-green-800">Final Amount (After Discount):</span>
              <span className="text-xl font-bold text-green-600">৳{finalAmount.toLocaleString()}</span>
            </div>
            {entries.length > 1 && (
              <p className="mt-2 text-xs text-green-800">
                Saved as {entries.length} entries:{' '}
                {entries.map((e) => `${feeTypeLabel(e.fee_type, 'Other fee')} ৳${e.amount_paid.toLocaleString()}`).join(', ')}.
                {discount > 0 && ' The discount comes off them in this order.'}
                {Number(formData.late_fine) > 0 && ' The late fine goes on the first one.'}
              </p>
            )}
          </div>

          {/* Received Date and Method */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Received Date <span className="text-red-500">*</span>
              </label>
              <input
                type="date"
                name="payment_date"
                value={formData.payment_date}
                onChange={handleChange}
                required
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Payment Method <span className="text-red-500">*</span>
              </label>
              <Select
                name="payment_method"
                value={formData.payment_method}
                onChange={handleChange}
                required
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              >
                {PAYMENT_METHOD_OPTIONS.map((method) => (
                  <option key={method.value} value={method.value}>
                    {method.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {/* Transaction ID */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Transaction ID
            </label>
            <input
              type="text"
              name="transaction_id"
              value={formData.transaction_id}
              onChange={handleChange}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              placeholder="Enter transaction reference (optional)"
            />
          </div>

          {/* Remarks */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Remarks
            </label>
            <textarea
              name="remarks"
              value={formData.remarks}
              onChange={handleChange}
              rows="3"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              placeholder="Any additional notes..."
            />
          </div>
        </form>

        {/* Footer - Fixed at bottom */}
        <div className="flex-shrink-0 flex items-center justify-end gap-3 p-6 border-t border-gray-200 bg-white">
          <button
            type="button"
            onClick={onClose}
            className="px-6 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={loading}
            className="px-6 py-2 bg-gradient-to-r from-blue-600 to-purple-600 text-white rounded-lg hover:from-blue-700 hover:to-purple-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? 'Adding...' : 'Add Fee'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default AddPaymentModal;
