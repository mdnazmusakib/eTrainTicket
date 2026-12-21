import { NavLink } from 'react-router';

/** The look of everything in the menu. On a phone, each one is a full line. */
export const HEADER_ITEM =
  'flex min-h-11 items-center rounded-md px-3 hover:bg-brand-dark';

/** A link in the menu. The link of the current page is darker. */
export default function HeaderLink({ className = '', ...props }) {
  return (
    <NavLink
      // Without "end", /organizer would also be the current page on /organizer/trips.
      end
      // NavLink also sets aria-current="page", so screen readers know it too.
      className={({ isActive }) =>
        `${HEADER_ITEM} ${isActive ? 'bg-brand-dark font-medium' : ''} ${className}`
      }
      {...props}
    />
  );
}
