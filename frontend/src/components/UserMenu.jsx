import { useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { useAuth } from '../context/AuthContext';
import { ROLE_PAGES } from '../routes/rolePages';

/** The right side of the header: login links, or the user and the logout button. */
export default function UserMenu() {
  const { status, user, logout } = useAuth();
  const navigate = useNavigate();
  const [hasFailed, setHasFailed] = useState(false);

  async function handleLogout() {
    setHasFailed(false);
    try {
      // WHY first to the home page: a protected page would send the user to the
      // login page, and the next user of this PC would come back to it.
      await navigate('/');
      await logout();
    } catch {
      setHasFailed(true);
    }
  }

  if (status === 'loading') {
    return null;
  }
  if (status === 'guest') {
    return (
      <>
        <Link to="/login" className="underline">
          Log in
        </Link>
        <Link to="/register" className="underline">
          Register
        </Link>
      </>
    );
  }

  return (
    <>
      <Link to="/bookings" className="underline">
        My bookings
      </Link>
      <Link to="/email" className="underline">
        Emails
      </Link>
      <Link to="/sms" className="underline">
        SMS
      </Link>
      <Link to="/profile" className="max-w-48 truncate underline">
        {user.name}
      </Link>
      {!user.isVerified && (
        <Link to="/verify-email" className="underline">
          Verify email
        </Link>
      )}
      {ROLE_PAGES[user.role]?.map(({ path, title }) => (
        <Link key={path} to={path} className="underline">
          {title}
        </Link>
      ))}
      <button onClick={handleLogout} className="cursor-pointer underline">
        Log out
      </button>
      {hasFailed && <span role="alert">Logout failed. Please try again.</span>}
    </>
  );
}
