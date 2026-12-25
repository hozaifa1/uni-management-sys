/** Six random digits, such as "048213". */
export const generatePassword = () => {
  // Skip the uneven tail, so every number is equally likely.
  const limit = 4294000000;
  let number;
  do {
    [number] = crypto.getRandomValues(new Uint32Array(1));
  } while (number >= limit);
  return String(number % 1000000).padStart(6, '0');
};
