// Intakes offered when adding, editing or filtering students, by course.
export const INTAKE_OPTIONS = {
  BBA: ['15th', '16th', '17th', '18th', '19th', '20th'],
  MBA: ['9th', '10th', '11th'],
  CSE: ['1st', '2nd'],
  THM: ['1st'],
};

// Most filters list only the intakes found in the records. A newly opened
// intake has none yet, so it is listed here to show up in them anyway.
const NEW_INTAKES = {
  MBA: ['11th'],
};

/** Intakes found in the records plus the new ones, in numeric order. */
export const withNewIntakes = (intakes, course) => {
  const added = course ? NEW_INTAKES[course] || [] : Object.values(NEW_INTAKES).flat();
  return [...new Set([...intakes, ...added])]
    .sort((a, b) => parseInt(a, 10) - parseInt(b, 10) || a.localeCompare(b));
};
