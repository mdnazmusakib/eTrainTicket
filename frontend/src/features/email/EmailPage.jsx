import PagedList from '../../components/PagedList';
import PageHeading from '../../components/PageHeading';
import { formatMoment } from '../../lib/dates';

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
  const { toEmail, subject, text, createdAt } = email;

  return (
    <li className="mt-3 rounded-lg border border-line bg-white">
      {/* The browser opens and closes it, also with the keyboard. */}
      <details>
        <summary className="cursor-pointer p-4 wrap-anywhere sm:px-6">
          <span className="font-bold">{subject}</span>
          <span className="mt-1 block text-sm text-slate-600">
            Sent to {toEmail}, {formatMoment(createdAt)}
          </span>
        </summary>
        <p className="border-t border-slate-200 p-4 sm:p-6 wrap-anywhere whitespace-pre-line">
          <EmailText text={text} />
        </p>
      </details>
    </li>
  );
}

/** The emails of the last days that the app has sent to this user (AD-64). */
export default function EmailPage() {
  return (
    <>
      <PageHeading>Emails</PageHeading>
      <p className="mt-2">
        Showing emails from the last 3 days. Choose one to read it. This is a
        simulation: no email goes to a real mailbox.
      </p>
      <PagedList
        path="/emails"
        name="emails"
        emptyText="No emails in the last 3 days."
        renderRow={(email) => <EmailRow key={email.id} email={email} />}
      />
    </>
  );
}
