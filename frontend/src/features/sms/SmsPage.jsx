import { useEffect, useState } from 'react';

import { getSms } from '../../api/profile.api';
import PageHeading from '../../components/PageHeading';

const TIME_FORMAT = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Dhaka',
});

/** The simulated SMS of this user (BR-01). Nothing is sent to a real phone. */
export default function SmsPage() {
  const [messages, setMessages] = useState(null);
  const [hasFailed, setHasFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    getSms({ signal: controller.signal }).then(setMessages, () => {
      // We cancelled it ourselves, because the user left the page.
      if (!controller.signal.aborted) {
        setHasFailed(true);
      }
    });

    return () => controller.abort();
  }, []);

  return (
    <>
      <PageHeading>SMS messages</PageHeading>
      <p className="mt-2">
        This is a simulation. No SMS goes to a real phone. Reload the page to
        see new messages.
      </p>
      {hasFailed && (
        <p role="alert" className="mt-4 font-medium text-red-700">
          The messages could not be loaded. Please try again.
        </p>
      )}
      {!hasFailed && !messages && (
        <p role="status" className="mt-4">
          Loading...
        </p>
      )}
      {messages?.length === 0 && <p className="mt-4">No messages yet.</p>}
      <ul>
        {messages?.map(({ id, phone, text, createdAt }) => (
          <li
            key={id}
            className="mt-4 rounded-md border border-slate-300 bg-white p-4"
          >
            <p className="text-sm text-slate-600">
              To {phone}, {TIME_FORMAT.format(new Date(createdAt))}
            </p>
            <p className="mt-1">{text}</p>
          </li>
        ))}
      </ul>
    </>
  );
}
