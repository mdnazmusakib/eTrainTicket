import SubmitForm from './SubmitForm';

/**
 * The frame of a page with one form.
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
      <SubmitForm form={form} button={button}>
        {children}
      </SubmitForm>
      {footer}
    </div>
  );
}
