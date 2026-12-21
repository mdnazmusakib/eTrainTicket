import { Link } from 'react-router';

/**
 * A link on its own line, high enough for a finger. For a link in a sentence,
 * use a normal Link.
 *
 * @param {object} props - All other props go to the link.
 * @param {string} [props.className] - only for the place: margin
 */
export default function TextLink({ className = '', ...props }) {
  return (
    <Link
      className={`inline-flex min-h-11 items-center font-medium text-brand underline ${className}`}
      {...props}
    />
  );
}
