import { useId } from 'react';

/**
 * A label, an input and its help or error text, connected for screen readers.
 *
 * @param {object} props - All other props go to the input. With "rows", it is a
 *   field for longer texts.
 * @param {string} props.label
 * @param {string} [props.hint]
 * @param {string} [props.error]
 */
export default function TextField({ label, hint, error, ...inputProps }) {
  const id = useId();
  const note = error ?? hint;
  const Input = inputProps.rows ? 'textarea' : 'input';

  return (
    <div className="mt-4">
      <label htmlFor={id} className="block font-medium">
        {label}
      </label>
      <Input
        id={id}
        required
        aria-invalid={Boolean(error)}
        aria-describedby={note ? `${id}-note` : undefined}
        className={`mt-1 w-full rounded-md border bg-white px-3 py-2 ${
          error ? 'border-red-700' : 'border-slate-500'
        }`}
        {...inputProps}
      />
      {note && (
        <p
          id={`${id}-note`}
          className={`mt-1 text-sm ${error ? 'text-red-700' : 'text-slate-600'}`}
        >
          {note}
        </p>
      )}
    </div>
  );
}
