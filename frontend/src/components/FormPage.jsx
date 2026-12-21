import FormCard from './FormCard';
import SubmitForm from './SubmitForm';
import PageHeading from './PageHeading';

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
      <PageHeading>{title}</PageHeading>
      {intro}
      <FormCard className="mt-4">
        <SubmitForm form={form} button={button}>
          {children}
        </SubmitForm>
      </FormCard>
      {footer}
    </div>
  );
}
