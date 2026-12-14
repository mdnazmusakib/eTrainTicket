import { useState } from 'react';
import { Link } from 'react-router';

import { resendCode } from '../../api/auth.api';
import FormPage from '../../components/FormPage';
import TextField from '../../components/TextField';
import { useAuth } from '../../context/AuthContext';
import { useSubmit } from '../../hooks/useSubmit';

/** The user types the 6-digit code from the email (BR-01). */
export default function VerifyEmailPage() {
  const { user, verifyEmail } = useAuth();
  const [isResent, setIsResent] = useState(false);
  const form = useSubmit(({ code }) => verifyEmail(code));
  const resendForm = useSubmit(async () => {
    setIsResent(false);
    await resendCode();
    setIsResent(true);
  });

  if (user.isVerified) {
    return (
      <>
        <h1 className="text-2xl font-bold">Your email is verified</h1>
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
        <form onSubmit={resendForm.handleSubmit} className="mt-4">
          <button
            disabled={resendForm.isSending}
            className="cursor-pointer text-emerald-800 underline disabled:text-slate-600"
          >
            Send a new code
          </button>
          {isResent && (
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
      }
    >
      <TextField
        label="Code"
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        title="6 digits"
        error={form.fieldErrors.code}
      />
    </FormPage>
  );
}
