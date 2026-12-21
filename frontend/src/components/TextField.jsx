import { useId } from 'react';

/**
 * A label, an input and its help or error text, connected for screen readers.
 *
 * @param {object} props - All other props go to the input. With "rows", it is a
 *   field for longer texts.
 * @param {string} props.label
 * @param {string} [props.hint]
 * @param {string} [props.error]
 * @param {import('react').ReactNode} [props.children] - A button inside the
 *   input, at its right end.
 */
export default function TextField({
  label,
  hint,
  error,
  children,
  ...inputProps
}) {
  const id = useId();
  const note = error ?? hint;
  const Input = inputProps.rows ? 'textarea' : 'input';

  return (
    <div className="mt-4">
      <label htmlFor={id} className="block font-medium">
        {label}
      </label>
      <div className="relative mt-1 flex">
        <Input
          id={id}
          required
          aria-invalid={Boolean(error)}
          aria-describedby={note ? `${id}-note` : undefined}
          // Edge has its own eye button (ms-reveal). Two eyes would be confusing.
          className={`min-h-11 w-full rounded-md border bg-white py-2 pl-3 [&::-ms-reveal]:hidden ${
            children ? 'pr-12' : 'pr-3'
          } ${error ? 'border-danger' : 'border-slate-500'}`}
          {...inputProps}
        />
        {children}
      </div>
      {note && (
        <p
          id={`${id}-note`}
          className={`mt-1 text-sm ${error ? 'text-danger' : 'text-slate-600'}`}
        >
          {note}
        </p>
      )}
    </div>
  );
}
