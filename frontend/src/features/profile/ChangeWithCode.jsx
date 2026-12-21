import { useState } from 'react';

import Button from '../../components/Button';
import PasswordField from '../../components/PasswordField';
import SubmitForm from '../../components/SubmitForm';
import TextField from '../../components/TextField';
import { useAuth } from '../../context/AuthContext';
import { useSubmit } from '../../hooks/useSubmit';
import CodeField from '../auth/CodeField';

/**
 * Changes the email or the phone number in two steps: first the new value and
 * the password, then the code. The old value counts until the code is right.
 *
 * @param {object} props
 * @param {string} props.value - The current email or phone number.
 * @param {object} props.input - Label, name and type of the field for the new value.
 * @param {import('react').ReactNode} props.sentText - Says where the code is.
 * @param {(input: object) => Promise<void>} props.request
 * @param {(code: string) => Promise<import('../../api/auth.api').User>} props.confirm
 */
export default function ChangeWithCode({
  value,
  input,
  sentText,
  request,
  confirm,
}) {
  const { updateUser } = useAuth();
  const [isCodeSent, setIsCodeSent] = useState(false);
  const requestForm = useSubmit(async (values) => {
    await request(values);
    setIsCodeSent(true);
  });
  const confirmForm = useSubmit(async ({ code }) => {
    updateUser(await confirm(code));
    setIsCodeSent(false);
  });

  return (
    <>
      <p className="mt-2 break-words">{value}</p>
      {isCodeSent ? (
        <>
          <p className="mt-2">{sentText}</p>
          <SubmitForm form={confirmForm} button="Confirm">
            <CodeField error={confirmForm.fieldErrors.code} />
          </SubmitForm>
          <Button
            look="quiet"
            onClick={() => setIsCodeSent(false)}
            className="mt-3 w-full"
          >
            Back
          </Button>
        </>
      ) : (
        <>
          {confirmForm.isDone && (
            <p role="status" className="mt-2 font-medium text-brand">
              The change is saved.
            </p>
          )}
          <SubmitForm form={requestForm} button="Send code">
            <TextField {...input} error={requestForm.fieldErrors[input.name]} />
            <PasswordField
              label="Current password"
              name="currentPassword"
              autoComplete="current-password"
              error={requestForm.fieldErrors.currentPassword}
            />
          </SubmitForm>
        </>
      )}
    </>
  );
}
