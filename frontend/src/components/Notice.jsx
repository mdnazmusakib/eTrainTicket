const TONES = {
  success: 'border-brand bg-emerald-50',
  warning: 'border-amber-600 bg-amber-50',
  danger: 'border-danger bg-red-50',
  info: 'border-sky-800 bg-sky-50',
};

/**
 * A coloured box for something that people must not miss. The words must say
 * everything, because some people cannot see the colour.
 *
 * @param {object} props - All other props go to the section, for example role="status".
 * @param {keyof typeof TONES} props.tone
 * @param {string} [props.className] - only for the place: margin
 */
export default function Notice({ tone, className = 'mt-4', ...props }) {
  return (
    <section
      className={`rounded-lg border p-4 sm:px-6 ${TONES[tone]} ${className}`}
      {...props}
    />
  );
}
