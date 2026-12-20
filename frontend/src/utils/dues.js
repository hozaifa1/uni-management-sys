export const TUITION_MONTHS = 6;

// Semester fee plus the semester's tuition, less what was received. Negative
// means overpaid. Null when the record has no fees set, so nothing to work out.
export const semesterDue = (s) => {
  const fees = Number(s.semester_fee || 0) + TUITION_MONTHS * Number(s.monthly_tuition_fee || 0);
  return fees ? fees - Number(s.received_to_date || 0) : null;
};
