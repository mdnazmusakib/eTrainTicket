import { Link, useNavigate } from 'react-router';

import { register } from '../../api/auth.api';
import FormPage from '../../components/FormPage';
import PasswordField from '../../components/PasswordField';
import TextField from '../../components/TextField';
import { useAuth } from '../../context/AuthContext';
import { useSubmit } from '../../hooks/useSubmit';
import { NID_INPUT } from './nidInput';
import { PHONE_INPUT } from './phoneInput';

/** Creates an account and logs in. Then GuestRoute opens the page for the code. */
export default function RegisterPage() {
  const { login, setEmailCode } = useAuth();
  const navigate = useNavigate();

  const form = useSubmit(async (account) => {
    const { emailCode } = await register(account);
    // Before the login, because this page is gone right after it.
    setEmailCode(emailCode);

    try {
      await login({ phone: account.phone, password: account.password });
    } catch {
      // WHY not an error here: the account exists. Sending this form again would
      // only say "already registered".
      navigate('/login', {
        state: { notice: 'Your account is ready. Please log in.' },
      });
    }
  });
  const errors = form.fieldErrors;

  return (
    <FormPage
      title="Create an account"
      button="Create account"
      form={form}
      intro={
        <p className="mt-2">
          This is a learning project. Please do not enter a real NID number.
        </p>
      }
      footer={
        <p className="mt-4">
          Already registered?{' '}
          <Link to="/login" className="text-emerald-800 underline">
            Log in
          </Link>
        </p>
      }
    >
      <TextField
        label="Full name"
        name="name"
        autoComplete="name"
        maxLength={100}
        error={errors.name}
      />
      <TextField
        label="Email"
        name="email"
        type="email"
        autoComplete="email"
        hint="We never send a real email. You read your emails on this website."
        error={errors.email}
      />
      <TextField {...PHONE_INPUT} error={errors.phone} />
      <TextField {...NID_INPUT} error={errors.nid} />
      <PasswordField
        label="Password"
        name="password"
        autoComplete="new-password"
        minLength={8}
        hint="At least 8 characters"
        error={errors.password}
      />
    </FormPage>
  );
}
