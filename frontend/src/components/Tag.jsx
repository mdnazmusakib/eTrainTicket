/** A short word about something, for example "Holiday train". */
export default function Tag({ children }) {
  return (
    <p className="rounded bg-amber-100 px-2 py-1 text-sm font-medium text-amber-950">
      {children}
    </p>
  );
}
