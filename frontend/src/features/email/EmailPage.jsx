import { authorizedRequest } from '../../api/session';
import PagedList from '../../components/PagedList';
import PageHeading from '../../components/PageHeading';
import { useApi } from '../../hooks/useApi';
import { formatMoment } from '../../lib/dates';

const CARD = 'mt-3 rounded-lg border border-slate-300 bg-white';

/**
 * The text of an email, with links that work.
 *
 * WHY no HTML from the email: React shows everything as text, so nothing in an
 * email can run as code on our page.
 */
function EmailText({ text }) {
  // The round brackets keep the links in the result: text, link, text, ...
  return text.split(/(https?:\/\/\S+)/).map((part, index) =>
    index % 2 === 1 ? (
      <a key={index} href={part} className="underline">
        {part}
      </a>
    ) : (
      part
    ),
  );
}

function EmailRow({ email }) {
  const { toEmail, subject, text, status, createdAt } = email;

  return (
    <li className={CARD}>
      {/* The browser opens and closes it, also with the keyboard. */}
      <details>
        <summary className="cursor-pointer p-4 wrap-anywhere">
          <span className="font-bold">{subject}</span>
          <span className="mt-1 block text-sm text-slate-600">
            {status === 'SENT' ? (
              'Sent'
            ) : (
              <span className="font-medium text-red-700">
                Could not be sent
              </span>
            )}{' '}
            to {toEmail}, {formatMoment(createdAt)}
          </span>
        </summary>
        <p className="border-t border-slate-200 p-4 wrap-anywhere whitespace-pre-line">
          <EmailText text={text} />
        </p>
      </details>
    </li>
  );
}

/** Emails that go out later, for example the question after a journey. */
function WaitingEmails() {
  const { data } = useApi('/emails/waiting', authorizedRequest);

  // WHY no error here: the list below is more important, and shows its own.
  if (!data?.emails.length) {
    return null;
  }
  return (
    <section aria-labelledby="waiting">
      <h2 id="waiting" className="mt-6 text-xl font-bold">
        Not sent yet
      </h2>
      <ul>
        {data.emails.map(({ id, subject, toEmail, sendAfter }) => (
          <li key={id} className={`${CARD} p-4 wrap-anywhere`}>
            <p className="font-bold">{subject}</p>
            <p className="mt-1 text-sm text-slate-600">
              Goes to {toEmail}, {formatMoment(sendAfter)}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The emails of the last days that the app has sent to this user (AD-64). */
export default function EmailPage() {
  return (
    <>
      <PageHeading>Emails</PageHeading>
      <p className="mt-2">
        Showing emails from the last 3 days. Choose one to read it. Verification
        codes are only in your mailbox.
      </p>
      <WaitingEmails />
      <section aria-labelledby="sent">
        <h2 id="sent" className="mt-6 text-xl font-bold">
          Sent
        </h2>
        <PagedList
          path="/emails"
          name="emails"
          emptyText="No emails in the last 3 days."
          renderRow={(email) => <EmailRow key={email.id} email={email} />}
        />
      </section>
    </>
  );
}
