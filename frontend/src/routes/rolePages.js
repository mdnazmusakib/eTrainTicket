/** Role -> the page that only this role may open. It also gets a link in the header. */
export const ROLE_PAGES = {
  ADMIN: { path: '/admin', title: 'User roles' },
  // The portals of the staff are built in phase P8.
  ORGANIZER: { path: '/organizer', title: 'Organizer portal' },
  COUNTER_STAFF: { path: '/counter', title: 'Counter portal' },
  TTE: { path: '/tte', title: 'TTE portal' },
};
