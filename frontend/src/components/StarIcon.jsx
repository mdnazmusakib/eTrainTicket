/**
 * One star. Only a picture, so the text next to it must say the same.
 *
 * @param {object} props
 * @param {boolean} [props.isFull]
 * @param {string} [props.className] - The size.
 */
export default function StarIcon({ isFull = true, className = 'size-4' }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      strokeWidth="1.5"
      strokeLinejoin="round"
      className={`shrink-0 stroke-amber-600 ${isFull ? 'fill-amber-500' : 'fill-white'} ${className}`}
    >
      <path d="M12 2.5l2.94 5.96 6.56.95-4.75 4.63 1.12 6.54L12 17.49l-5.87 3.09 1.12-6.54L2.5 9.41l6.56-.95z" />
    </svg>
  );
}
