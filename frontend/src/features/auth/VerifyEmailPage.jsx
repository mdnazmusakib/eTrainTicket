import { useState } from 'react';
import { Link } from 'react-router';

import { resendCode, verifyEmail } from '../../api/auth.api';
import Button from '../../components/Button';
import FormPage from '../../components/FormPage';
import TextLink from '../../components/TextLink';
import { useAuth } from '../../context/AuthContext';
import { useSubmit } from '../../hooks/useSubmit';
import CodeDialog from './CodeDialog';
import CodeField from './CodeField';
import PageHeading from '../../components/PageHeading';

/** The user types the 6-digit code from the email (BR-01). */
export default function VerifyEmailPage() {
  const { user, updateUser, emailCode, setEmailCode } = useAuth();
  const [chosenCode, setChosenCode] = useState('');
  const form = useSubmit(async ({ code }) =>
    updateUser(await verifyEmail(code)),
  );
  const resendForm = useSubmit(async () => setEmailCode(await resendCode()));

  if (user.isVerified) {
    return (
      <>
        <PageHeading>Your email is verified</PageHeading>
        <TextLink to="/" className="mt-2">
          Go to the home page
        </TextLink>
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
          There is a 6-digit code for <strong>{user.email}</strong> on the page{' '}
          <Link to="/email" className="text-brand underline">
            Emails
          </Link>
          . It works for 10 minutes.
        </p>
      }
      footer={
        <>
          <form onSubmit={resendForm.handleSubmit} className="mt-4">
            <Button type="submit" look="quiet" disabled={resendForm.isSending}>
              Send a new code
            </Button>
            {resendForm.isDone && (
              <p role="status" className="mt-2">
                There is a new code. The old one no longer works.
              </p>
            )}
            {resendForm.message && (
              <p role="alert" className="mt-2 font-medium text-danger">
                {resendForm.message}
              </p>
            )}
          </form>
          {emailCode && (
            <CodeDialog
              code={emailCode}
              onUse={() => {
                setChosenCode(emailCode);
                setEmailCode(null);
              }}
              onClose={() => setEmailCode(null)}
            />
          )}
          <p className="mt-4">
            Wrong address?{' '}
            <Link to="/profile" className="text-brand underline">
              Change it in your profile
            </Link>
          </p>
        </>
      }
    >
      {/* The key makes a new field, so the chosen code replaces a typed one. */}
      <CodeField
        key={chosenCode}
        defaultValue={chosenCode}
        autoFocus={chosenCode !== ''}
        error={form.fieldErrors.code}
      />
    </FormPage>
  );
}
