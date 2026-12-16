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
  COUNTER_STAFF: [
    { path: '/counter', title: 'Sell tickets' },
    { path: '/counter/refunds', title: 'Refunds' },
    { path: '/counter/sales', title: "Today's sales" },
  ],
  // This portal comes in the last part of phase P8.
  TTE: [{ path: '/tte', title: 'TTE portal' }],
};
