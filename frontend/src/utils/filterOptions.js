const splitWords = (text) => text.toLowerCase().split(/[\s\-–—()/&.,:•]+/).filter(Boolean);

/**
 * Options matching what the user typed.
 *
 * Every typed word must start a word of the label, so "c" finds "Conveyance"
 * and "NU Center Fees" but not "Electricity Bill". Labels that start with the
 * typed text come first. If nothing matches that way, two or more
 * characters anywhere in the label count, so the end of a student ID still
 * finds the student.
 */
export const filterOptions = (options, query) => {
  const typed = query.trim().toLowerCase();
  if (!typed) return options;

  const typedWords = splitWords(typed);
  // The empty option ("Select...", "All ...") is a prompt, not a result.
  const choices = options.filter((option) => option.value !== '');

  const matches = choices.filter((option) => {
    const label = option.label.toLowerCase();
    if (label.startsWith(typed)) return true;
    const labelWords = splitWords(label);
    return typedWords.length > 0
      && typedWords.every((word) => labelWords.some((labelWord) => labelWord.startsWith(word)));
  });

  if (matches.length === 0 && typed.length > 1) {
    const parts = typed.split(/\s+/);
    return choices.filter((option) => parts.every((part) => option.label.toLowerCase().includes(part)));
  }

  const startsWithTyped = (option) => option.label.toLowerCase().startsWith(typed);
  return [...matches.filter(startsWithTyped), ...matches.filter((option) => !startsWithTyped(option))];
};
