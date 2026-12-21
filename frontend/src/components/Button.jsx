import { Link } from 'react-router';

/** primary = the main step of a page, quiet = the less important one, danger = nobody can undo it. */
const LOOKS = {
  primary: 'bg-brand text-white hover:bg-brand-dark',
  quiet: 'border border-slate-400 bg-white text-slate-900 hover:bg-slate-100',
  danger: 'bg-danger text-white hover:bg-danger-dark',
};

/**
 * The one look of all buttons. With "to", it is a link that looks like a button.
 *
 * @param {object} props - All other props go to the button or the link.
 * @param {keyof typeof LOOKS} [props.look]
 * @param {string} [props.to] - the page that it opens
 * @param {string} [props.className] - only for the place: margin and width
 */
export default function Button({
  look = 'primary',
  to,
  className = '',
  ...props
}) {
  const allClasses = `inline-flex min-h-11 items-center justify-center rounded-md px-5 py-2 text-center font-medium disabled:cursor-not-allowed disabled:border-transparent disabled:bg-slate-200 disabled:text-slate-600 ${LOOKS[look]} ${className}`;

  if (to) {
    return <Link to={to} className={allClasses} {...props} />;
  }
  // WHY type="button": without it, a button inside a form sends the form.
  return <button type="button" className={allClasses} {...props} />;
}
