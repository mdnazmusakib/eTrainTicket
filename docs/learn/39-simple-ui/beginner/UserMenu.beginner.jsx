/*
 * Task 39, step 1 (2026-12-17): the short menu
 * Study snapshot: not maintained, not imported by the app.
 */
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { useAuth } from '../context/AuthContext';
import { ROLE_PAGES } from '../routes/rolePages';

export default function UserMenu() {
  const { status, user, logout } = useAuth();
  const navigate = useNavigate();
  const [hasFailed, setHasFailed] = useState(false);
  const [isAccountOpen, setIsAccountOpen] = useState(false);

  async function handleLogout() {
    setHasFailed(false);
    try {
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
        <Link to="/login" className="py-2">
          Log in
        </Link>
        <Link to="/register" className="py-2">
          Register
        </Link>
      </>
    );
  }

  const rolePages = ROLE_PAGES[user.role] ?? [];
  return (
    <>
      <Link to="/bookings" className="py-2">
        My bookings
      </Link>
      {rolePages.map((page) => (
        <Link key={page.path} to={page.path} className="py-2">
          {page.title}
        </Link>
      ))}
      {!user.isVerified && (
        <Link to="/verify-email" className="py-2">
          Verify email
        </Link>
      )}
      <div className="relative">
        <button
          type="button"
          aria-expanded={isAccountOpen}
          onClick={() => setIsAccountOpen(!isAccountOpen)}
          className="hidden py-2 lg:block"
        >
          <span>{user.name}</span>
        </button>
        <div
          className={`${isAccountOpen ? 'lg:flex' : 'lg:hidden'} flex flex-col lg:absolute lg:right-0 lg:w-48 lg:bg-white lg:p-2 lg:text-slate-900`}
        >
          <Link to="/profile" className="py-2">
            Profile
          </Link>
          <Link to="/email" className="py-2">
            Emails
          </Link>
          <Link to="/sms" className="py-2">
            SMS
          </Link>
          <button onClick={handleLogout} className="py-2 text-left">
            Log out
          </button>
        </div>
      </div>
      {hasFailed && <span role="alert">Logout failed. Please try again.</span>}
    </>
  );
}
