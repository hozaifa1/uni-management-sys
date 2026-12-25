// Without 0/O, 1/l/I and similar pairs, which are easy to misread.
const LETTERS = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
const DIGITS = '23456789';

const pick = (characters) => {
  // Skip the uneven tail, so every character is equally likely.
  const limit = 256 - (256 % characters.length);
  let byte;
  do {
    [byte] = crypto.getRandomValues(new Uint8Array(1));
  } while (byte >= limit);
  return characters[byte % characters.length];
};

/**
 * A random password such as "kTq7-Wmx4-Rb29". There are so many possible ones
 * that two students getting the same password is not a practical concern.
 */
export const generatePassword = () =>
  Array.from({ length: 3 }, () =>
    pick(LETTERS) + pick(LETTERS) + pick(LETTERS + DIGITS) + pick(DIGITS)
  ).join('-');
