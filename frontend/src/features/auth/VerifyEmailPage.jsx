import { Link } from 'react-router';

import { resendCode, verifyEmail } from '../../api/auth.api';
import FormPage from '../../components/FormPage';
import { useAuth } from '../../context/AuthContext';
import { useSubmit } from '../../hooks/useSubmit';
import CodeField from './CodeField';
import PageHeading from '../../components/PageHeading';

/** The user types the 6-digit code from the email (BR-01). */
export default function VerifyEmailPage() {
  const { user, updateUser } = useAuth();
  const form = useSubmit(async ({ code }) =>
    updateUser(await verifyEmail(code)),
  );
  const resendForm = useSubmit(resendCode);

  if (user.isVerified) {
    return (
      <>
        <PageHeading>Your email is verified</PageHeading>
        <Link to="/" className="mt-4 inline-block text-emerald-800 underline">
          Go to the home page
        </Link>
      </>
    );
  }

  return (
    <FormPage
      title="Verify your email"
      button="Verify"
      form={form}
      intro={
        <p className="mt-2 break-words">
          We sent a 6-digit code to <strong>{user.email}</strong>. It works for
          10 minutes.
        </p>
      }
      footer={
        <>
          <form onSubmit={resendForm.handleSubmit} className="mt-4">
            <button
              disabled={resendForm.isSending}
              className="cursor-pointer text-emerald-800 underline disabled:text-slate-600"
            >
              Send a new code
            </button>
            {resendForm.isDone && (
              <p role="status" className="mt-2">
                We sent a new code. The old one no longer works.
              </p>
            )}
            {resendForm.message && (
              <p role="alert" className="mt-2 font-medium text-red-700">
                {resendForm.message}
              </p>
            )}
          </form>
          <p className="mt-4">
            Wrong address?{' '}
            <Link to="/profile" className="text-emerald-800 underline">
              Change it in your profile
            </Link>
          </p>
        </>
      }
    >
      <CodeField error={form.fieldErrors.code} />
    </FormPage>
  );
}
