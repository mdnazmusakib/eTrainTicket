/**
 * A form with its fields, a button and the result.
 *
 * @param {object} props
 * @param {ReturnType<typeof import('../hooks/useSubmit').useSubmit>} props.form
 * @param {string} props.button
 * @param {string} [props.doneText] - Shown after success.
 * @param {import('react').ReactNode} props.children - The fields.
 */
export default function SubmitForm({ form, button, doneText, children }) {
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
        disabled={form.isSending}
        className="mt-6 w-full cursor-pointer rounded-md bg-emerald-800 px-4 py-2 font-medium text-white hover:bg-emerald-900 disabled:cursor-default disabled:bg-slate-500"
      >
        {form.isSending ? 'Please wait...' : button}
      </button>
    </form>
  );
}
