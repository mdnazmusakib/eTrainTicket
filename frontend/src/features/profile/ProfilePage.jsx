import { Link } from 'react-router';

import {
  changeName,
  changePassword,
  confirmEmailChange,
  confirmPhoneChange,
  requestEmailChange,
  requestPhoneChange,
} from '../../api/profile.api';
import PasswordField from '../../components/PasswordField';
import SubmitForm from '../../components/SubmitForm';
import TextField from '../../components/TextField';
import { useAuth } from '../../context/AuthContext';
import { useSubmit } from '../../hooks/useSubmit';
import { PHONE_INPUT } from '../auth/phoneInput';
import ChangeWithCode from './ChangeWithCode';
import Section from './Section';
import PageHeading from '../../components/PageHeading';

function NameForm() {
  const { user, updateUser } = useAuth();
  const form = useSubmit(async ({ name }) =>
    updateUser(await changeName(name)),
  );

  return (
    <SubmitForm form={form} button="Save name" doneText="Your name is saved.">
      <TextField
        label="Full name"
        name="name"
        autoComplete="name"
        maxLength={100}
        defaultValue={user.name}
        error={form.fieldErrors.name}
      />
    </SubmitForm>
  );
}

function PasswordForm() {
  const { updateUser } = useAuth();
  const form = useSubmit(async (input, formElement) => {
    updateUser(await changePassword(input));
    formElement.reset();
  });

  return (
    <SubmitForm
      form={form}
      button="Change password"
      doneText="Your password is changed. All other devices are logged out."
    >
      <PasswordField
        label="Current password"
        name="currentPassword"
        autoComplete="current-password"
        error={form.fieldErrors.currentPassword}
      />
      <PasswordField
        label="New password"
        name="newPassword"
        autoComplete="new-password"
        minLength={8}
        hint="At least 8 characters"
        error={form.fieldErrors.newPassword}
      />
    </SubmitForm>
  );
}

/** The user's own account (R21.1, R21.2, BR-36). */
export default function ProfilePage() {
  const { user } = useAuth();

  return (
    <div className="mx-auto max-w-md">
      <PageHeading>Your profile</PageHeading>
      <p className="mt-2">The NID number cannot be changed.</p>

      <Section title="Name">
        <NameForm />
      </Section>

      <Section title="Email">
        <ChangeWithCode
          value={user.email}
          input={{
            label: 'New email',
            name: 'email',
            type: 'email',
            autoComplete: 'email',
          }}
          sentText={
            <>
              There is a new email. You find the code in{' '}
              <Link to="/email" target="_blank" className="underline">
                Emails
              </Link>{' '}
              (opens a new tab).
            </>
          }
          request={requestEmailChange}
          confirm={confirmEmailChange}
        />
      </Section>

      <Section title="Mobile number">
        <ChangeWithCode
          value={user.phone}
          input={{ ...PHONE_INPUT, label: 'New mobile number' }}
          sentText={
            <>
              There is a new SMS. You find the code in{' '}
              <Link to="/sms" target="_blank" className="underline">
                SMS messages
              </Link>{' '}
              (opens a new tab).
            </>
          }
          request={requestPhoneChange}
          confirm={confirmPhoneChange}
        />
      </Section>

      <Section title="Password">
        <PasswordForm />
      </Section>
    </div>
  );
}
