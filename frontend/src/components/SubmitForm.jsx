import Button from './Button';

/**
 * A form with its fields, a button and the result.
 *
 * @param {object} props
 * @param {ReturnType<typeof import('../hooks/useSubmit').useSubmit>} props.form
 * @param {string} props.button
 * @param {string} [props.doneText] - Shown after success.
 * @param {'primary' | 'quiet' | 'danger'} [props.look] - see Button
 * @param {boolean} [props.isDisabled] - Something is missing before this form.
 * @param {import('react').ReactNode} [props.children] - The fields.
 */
export default function SubmitForm({
  form,
  button,
  doneText,
  look = 'primary',
  isDisabled = false,
  children,
}) {
  return (
    <form onSubmit={form.handleSubmit}>
      {children}
      {form.message && (
        // role="alert": screen readers read it at once.
        <p role="alert" className="mt-4 font-medium text-danger">
          {form.message}
        </p>
      )}
      {form.isDone && doneText && (
        <p role="status" className="mt-4 font-medium text-brand">
          {doneText}
        </p>
      )}
      <Button
        type="submit"
        look={look}
        disabled={form.isSending || isDisabled}
        className="mt-6 w-full"
      >
        {form.isSending ? 'Please wait...' : button}
      </Button>
    </form>
  );
}
