import { useId } from 'react';

/**
 * A label, a list to choose from, and its help or error text.
 *
 * @param {object} props - All other props go to the select.
 * @param {string} props.label
 * @param {string} [props.error]
 * @param {import('react').ReactNode} props.children - The options.
 */
export default function SelectField({
  label,
  error,
  children,
  ...selectProps
}) {
  const id = useId();

  return (
    <div className="mt-4">
      <label htmlFor={id} className="block font-medium">
        {label}
      </label>
      <select
        id={id}
        required
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-note` : undefined}
        className={`mt-1 min-h-11 w-full rounded-md border bg-white px-3 py-2 ${error ? 'border-red-700' : 'border-slate-500'}`}
        {...selectProps}
      >
        {children}
      </select>
      {error && (
        <p id={`${id}-note`} className="mt-1 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
