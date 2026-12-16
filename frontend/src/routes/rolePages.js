/** Role -> the pages that only this role may open. They also get links in the header. */
export const ROLE_PAGES = {
  ADMIN: [
    { path: '/admin', title: 'User roles' },
    { path: '/admin/trips', title: 'Trips' },
    { path: '/admin/feedback', title: 'Passenger feedback' },
  ],
  ORGANIZER: [
    { path: '/organizer', title: 'XTRA coaches' },
    { path: '/organizer/holiday-trains', title: 'Holiday trains' },
    { path: '/organizer/trips', title: 'Trips' },
  ],
  // These portals come in the next parts of phase P8.
  COUNTER_STAFF: [{ path: '/counter', title: 'Counter portal' }],
  TTE: [{ path: '/tte', title: 'TTE portal' }],
};
