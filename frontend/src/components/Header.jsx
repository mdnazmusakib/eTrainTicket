import { useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { useAuth } from '../context/AuthContext';
import { useDisclosure } from '../hooks/useDisclosure';
import HeaderLink from './HeaderLink';
import UserMenu from './UserMenu';

/**
 * The green bar of every page. On a wide screen, all links are in one line. On a
 * small one, the button "Menu" shows them.
 */
export default function Header() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const { isOpen, toggle, areaRef, buttonRef } = useDisclosure();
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

  return (
    <header ref={areaRef} className="bg-brand text-white print:hidden">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 px-4 py-2">
        <Link
          to="/"
          className="mr-auto flex min-h-11 items-center text-xl font-bold"
        >
          eTrainTicket
        </Link>
        <button
          ref={buttonRef}
          type="button"
          aria-expanded={isOpen}
          aria-controls="main-menu"
          onClick={toggle}
          className="min-h-11 rounded-md border border-white px-4 font-medium lg:hidden"
        >
          Menu
        </button>
        <nav
          id="main-menu"
          aria-label="Main menu"
          className={`${isOpen ? 'flex' : 'hidden'} -mx-3 mt-2 w-[calc(100%+1.5rem)] flex-col pb-2 lg:mx-0 lg:mt-0 lg:flex lg:w-auto lg:flex-row lg:items-center lg:pb-0`}
        >
          <HeaderLink to="/trains">Train information</HeaderLink>
          <HeaderLink to="/verify-ticket">Verify ticket</HeaderLink>
          <UserMenu onLogout={handleLogout} />
        </nav>
        {/* Outside of the menu, because the menu is closed by then. */}
        {hasFailed && (
          <p role="alert" className="w-full py-2">
            Logout failed. Please try again.
          </p>
        )}
      </div>
    </header>
  );
}
