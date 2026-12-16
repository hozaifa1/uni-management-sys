// Values match Payment.FEE_TYPE_CHOICES in the backend.
export const FEE_TYPES = [
  { value: 'tuition', label: 'Tuition Fee' },
  { value: 'application_fee', label: 'Application Fee' },
  { value: 'admission_fee', label: 'Admission Fee' },
  { value: 'mt_exam_fee', label: 'Midterm Exam Fee' },
  { value: 'nu_exam_fee', label: 'NU Exam Fee' },
  { value: 'nu_improvement_fee', label: 'Improvement/Retake NU Exam Fee' },
  { value: 'semester_fee', label: 'Semester Fee' },
  { value: 'library_deposit', label: 'Library Deposit' },
  { value: 'library_fine', label: 'Library Fine' },
  { value: 'lab_fee', label: 'Lab Fee' },
  { value: 'fine', label: 'Fine' },
  { value: 'other', label: 'Other' },
];

export const feeTypeLabel = (value, fallback = 'N/A') =>
  FEE_TYPES.find((type) => type.value === value)?.label || value?.replaceAll('_', ' ') || fallback;
