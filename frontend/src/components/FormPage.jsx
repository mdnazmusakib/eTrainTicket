/**
 * The frame of a page with one form: a title, the form, a message and a button.
 *
 * @param {object} props
 * @param {string} props.title
 * @param {string} props.button
 * @param {ReturnType<typeof import('../hooks/useSubmit').useSubmit>} props.form
 * @param {import('react').ReactNode} [props.intro]
 * @param {import('react').ReactNode} props.children - The fields.
 * @param {import('react').ReactNode} [props.footer]
 */
export default function FormPage({
  title,
  button,
  form,
  intro,
  children,
  footer,
}) {
  return (
    <div className="mx-auto max-w-md">
      <h1 className="text-2xl font-bold">{title}</h1>
      {intro}
      <form onSubmit={form.handleSubmit}>
        {children}
        {form.message && (
          // role="alert": screen readers read it at once.
          <p role="alert" className="mt-4 font-medium text-red-700">
            {form.message}
          </p>
        )}
        <button
          disabled={form.isSending}
          className="mt-6 w-full cursor-pointer rounded-md bg-emerald-800 px-4 py-2 font-medium text-white hover:bg-emerald-900 disabled:cursor-default disabled:bg-slate-500"
        >
          {form.isSending ? 'Please wait...' : button}
        </button>
      </form>
      {footer}
    </div>
  );
}
