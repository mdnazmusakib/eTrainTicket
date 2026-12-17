/**
 * An eye, or an eye with a line through it. Only a picture, so the button around
 * it needs a name.
 *
 * @param {object} props
 * @param {boolean} props.isCrossed
 */
export default function EyeIcon({ isCrossed }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-5 fill-none stroke-current"
    >
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {isCrossed && <path d="M4 4l16 16" />}
    </svg>
  );
}
