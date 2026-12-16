/** How the button looks. danger = nobody can undo it, quiet = the less important one. */
const LOOKS = {
  normal: 'bg-emerald-800 text-white hover:bg-emerald-900',
  danger: 'bg-red-700 text-white hover:bg-red-800',
  quiet: 'border border-slate-400 bg-white text-slate-900 hover:bg-slate-50',
};

/**
 * A form with its fields, a button and the result.
 *
 * @param {object} props
 * @param {ReturnType<typeof import('../hooks/useSubmit').useSubmit>} props.form
 * @param {string} props.button
 * @param {string} [props.doneText] - Shown after success.
 * @param {keyof typeof LOOKS} [props.look]
 * @param {boolean} [props.isDisabled] - Something is missing before this form.
 * @param {import('react').ReactNode} [props.children] - The fields.
 */
export default function SubmitForm({
  form,
  button,
  doneText,
  look = 'normal',
  isDisabled = false,
  children,
}) {
  return (
    <form onSubmit={form.handleSubmit}>
      {children}
      {form.message && (
        // role="alert": screen readers read it at once.
        <p role="alert" className="mt-4 font-medium text-red-700">
          {form.message}
        </p>
      )}
      {form.isDone && doneText && (
        <p role="status" className="mt-4 font-medium text-emerald-800">
          {doneText}
        </p>
      )}
      <button
        disabled={form.isSending || isDisabled}
        className={`mt-6 min-h-11 w-full cursor-pointer rounded-md px-4 py-2 font-medium disabled:cursor-default disabled:bg-slate-500 disabled:text-white ${LOOKS[look]}`}
      >
        {form.isSending ? 'Please wait...' : button}
      </button>
    </form>
  );
}
