import { useEffect, useState } from 'react';

import { getSms } from '../../api/profile.api';
import Card from '../../components/Card';
import PageHeading from '../../components/PageHeading';
import { formatMoment } from '../../lib/dates';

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
        Showing messages from the last 3 days. This is a simulation: no SMS goes
        to a real phone. Reload the page to see new messages.
      </p>
      {hasFailed && (
        <p role="alert" className="mt-4 font-medium text-danger">
          The messages could not be loaded. Please try again.
        </p>
      )}
      {!hasFailed && !messages && (
        <p role="status" className="mt-4">
          Loading...
        </p>
      )}
      {messages?.length === 0 && (
        <p className="mt-4">No messages in the last 3 days.</p>
      )}
      <ul>
        {messages?.map(({ id, phone, text, createdAt }) => (
          <Card as="li" key={id} className="mt-3">
            <p className="text-sm text-slate-600">
              To {phone}, {formatMoment(createdAt)}
            </p>
            <p className="mt-1 wrap-anywhere">{text}</p>
          </Card>
        ))}
      </ul>
    </>
  );
}
