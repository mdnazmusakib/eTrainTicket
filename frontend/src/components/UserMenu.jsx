import { useAuth } from '../context/AuthContext';
import { useDisclosure } from '../hooks/useDisclosure';
import { ROLE_PAGES } from '../routes/rolePages';
import HeaderLink, { HEADER_ITEM } from './HeaderLink';

/**
 * The pages about the account. On a wide screen, they open under the name of the
 * user. On a phone, they are the last lines of the menu.
 */
function AccountMenu({ name, onLogout }) {
  const { isOpen, toggle, areaRef, buttonRef } = useDisclosure();

  return (
    <div
      ref={areaRef}
      className="mt-2 border-t border-brand pt-2 lg:relative lg:mt-0 lg:border-0 lg:pt-0"
    >
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={isOpen}
        aria-controls="account-menu"
        onClick={toggle}
        className="hidden min-h-11 items-center gap-2 rounded-md px-3 hover:bg-brand-dark lg:flex"
      >
        <span className="sr-only">Account of</span>
        <span className="max-w-40 truncate">{name}</span>
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          className="size-4 fill-none stroke-current stroke-2"
        >
          <path d="m4 6 4 4 4-4" />
        </svg>
      </button>
      <div
        id="account-menu"
        className={`lg:absolute lg:right-0 lg:z-10 lg:mt-2 lg:w-48 lg:rounded-md lg:border lg:border-brand lg:bg-brand lg:p-1 ${isOpen ? '' : 'lg:hidden'}`}
      >
        <HeaderLink to="/profile">Profile</HeaderLink>
        <HeaderLink to="/email">Emails</HeaderLink>
        <HeaderLink to="/sms">SMS</HeaderLink>
        <button
          type="button"
          onClick={onLogout}
          className={`${HEADER_ITEM} w-full`}
        >
          Log out
        </button>
      </div>
    </div>
  );
}

/**
 * The part of the menu that depends on the user: the login links, or the own pages.
 *
 * @param {object} props
 * @param {() => Promise<void>} props.onLogout
 */
export default function UserMenu({ onLogout }) {
  const { status, user } = useAuth();

  if (status === 'loading') {
    return null;
  }
  if (status === 'guest') {
    return (
      <>
        <HeaderLink to="/login">Log in</HeaderLink>
        <HeaderLink to="/register">Register</HeaderLink>
      </>
    );
  }

  return (
    <>
      <HeaderLink to="/bookings">My bookings</HeaderLink>
      {ROLE_PAGES[user.role]?.map(({ path, title }) => (
        <HeaderLink key={path} to={path}>
          {title}
        </HeaderLink>
      ))}
      {/* Not under the name: without it, nobody can book. */}
      {!user.isVerified && (
        <HeaderLink to="/verify-email">Verify email</HeaderLink>
      )}
      <AccountMenu name={user.name} onLogout={onLogout} />
    </>
  );
}
