import { useState } from 'react';

import { changeRole, findUser } from '../../api/admin.api';
import SubmitForm from '../../components/SubmitForm';
import TextField from '../../components/TextField';
import { useSubmit } from '../../hooks/useSubmit';
import { PHONE_INPUT } from '../auth/phoneInput';
import { ROLE_NAMES } from './roleNames';
import PageHeading from '../../components/PageHeading';

/**
 * @param {object} props
 * @param {import('../../api/auth.api').User} props.user
 * @param {(user: import('../../api/auth.api').User) => void} props.onChange
 */
function RoleForm({ user, onChange }) {
  const form = useSubmit(async ({ role }) =>
    onChange(await changeRole(user.id, role)),
  );

  return (
    <section
      aria-label="Found user"
      className="mt-6 rounded-md border border-slate-300 bg-white p-4"
    >
      <p className="font-medium break-words">{user.name}</p>
      <p className="break-words">{user.email}</p>
      <p>
        {user.isVerified ? 'Email is verified' : 'Email is not verified yet'}
      </p>
      <p className="mt-2">
        Role now: <strong>{ROLE_NAMES[user.role] ?? 'Admin'}</strong>
      </p>
      {user.role === 'ADMIN' ? (
        <p className="mt-2">The role of the admin cannot change.</p>
      ) : (
        <SubmitForm
          form={form}
          button="Save role"
          doneText="The role is saved."
        >
          <label className="mt-4 block font-medium">
            New role
            <select
              name="role"
              defaultValue={user.role}
              className="mt-1 block w-full rounded-md border border-slate-500 bg-white px-3 py-2 font-normal"
            >
              {Object.entries(ROLE_NAMES).map(([role, name]) => (
                <option key={role} value={role}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </SubmitForm>
      )}
    </section>
  );
}

/** The admin gives roles to registered users (R1.6). */
export default function AdminPage() {
  const [user, setUser] = useState(null);
  const form = useSubmit(async ({ phone }) => {
    // Never show the last user next to an error for another number.
    setUser(null);
    setUser(await findUser(phone));
  });

  return (
    <div className="mx-auto max-w-md">
      <PageHeading>User roles</PageHeading>
      <p className="mt-2">
        Find a registered user by the mobile number. A staff role needs a
        verified email.
      </p>
      <SubmitForm form={form} button="Find user">
        <TextField {...PHONE_INPUT} error={form.fieldErrors.phone} />
      </SubmitForm>
      {/* key: another user gets a fresh form, without the old messages. */}
      {user && <RoleForm key={user.id} user={user} onChange={setUser} />}
    </div>
  );
}
