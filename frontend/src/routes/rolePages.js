/** Role -> the pages that only this role may open. They also get links in the header. */
export const ROLE_PAGES = {
  ADMIN: [
    { path: '/admin', title: 'User roles' },
    { path: '/admin/trips', title: 'Trips' },
    { path: '/admin/feedback', title: 'Passenger feedback' },
  ],
  // The portals of the staff are built in phase P8.
  ORGANIZER: [{ path: '/organizer', title: 'Organizer portal' }],
  COUNTER_STAFF: [{ path: '/counter', title: 'Counter portal' }],
  TTE: [{ path: '/tte', title: 'TTE portal' }],
};
