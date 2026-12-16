import { Link, useLocation } from 'react-router';

import FormPage from '../../components/FormPage';
import PasswordField from '../../components/PasswordField';
import TextField from '../../components/TextField';
import { useAuth } from '../../context/AuthContext';
import { useSubmit } from '../../hooks/useSubmit';
import { PHONE_INPUT } from './phoneInput';

/** After the login, GuestRoute opens the next page. */
export default function LoginPage() {
  const { login } = useAuth();
  const form = useSubmit(login);
  const { state } = useLocation();

  return (
    <FormPage
      title="Log in"
      button="Log in"
      form={form}
      intro={state?.notice && <p className="mt-2">{state.notice}</p>}
      footer={
        <p className="mt-4">
          No account yet?{' '}
          <Link to="/register" className="text-emerald-800 underline">
            Create an account
          </Link>
        </p>
      }
    >
      <TextField {...PHONE_INPUT} error={form.fieldErrors.phone} />
      <PasswordField
        label="Password"
        name="password"
        autoComplete="current-password"
        error={form.fieldErrors.password}
      />
    </FormPage>
  );
}
