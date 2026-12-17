/** The NID field looks the same on the register page and at the counter. */
export const NID_INPUT = {
  label: 'NID number',
  name: 'nid',
  inputMode: 'numeric',
  pattern: '[0-9]{10}|[0-9]{13}|[0-9]{17}',
  title: '10, 13 or 17 digits',
  hint: '10, 13 or 17 digits',
};
