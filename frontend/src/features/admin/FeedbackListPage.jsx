import { useSearchParams } from 'react-router';

import PagedList from '../../components/PagedList';
import PageHeading from '../../components/PageHeading';
import StarIcon from '../../components/StarIcon';
import TextField from '../../components/TextField';
import { formatDay, toDhakaDay } from '../../lib/dates';
import { countStars } from '../feedback/starText';

const toDay = (moment) => formatDay(toDhakaDay(new Date(moment)));

function FeedbackRow({ feedback }) {
  const { stars, review, complaint, createdAt, train } = feedback;

  return (
    <li className="mt-3 rounded-lg border border-slate-300 bg-white p-4">
      <h2 className="font-bold">
        {train.nameEn} ({train.number})
      </h2>
      <p className="mt-1">
        {feedback.from} to {feedback.to}, {toDay(feedback.departureAt)}
      </p>
      <p className="mt-2 flex items-center gap-1 font-medium">
        {stars ? (
          <>
            <StarIcon /> {countStars(stars)}
          </>
        ) : (
          'No stars'
        )}
      </p>
      {/* pre-line keeps the line breaks of the passenger. */}
      {review && (
        <p className="mt-2 wrap-anywhere whitespace-pre-line">
          <span className="font-medium">Review:</span> {review}
        </p>
      )}
      {complaint && (
        <p className="mt-2 border-l-4 border-red-700 pl-3 wrap-anywhere whitespace-pre-line">
          <span className="font-medium text-red-700">Complaint:</span>{' '}
          {complaint}
        </p>
      )}
      <p className="mt-2 text-sm text-slate-600">
        {feedback.passengerName}, PNR{' '}
        <span className="font-mono">{feedback.pnr}</span>, sent on{' '}
        {toDay(createdAt)}
      </p>
    </li>
  );
}

/** Everything that passengers have said. Only for the admin (R11.3). */
export default function FeedbackListPage() {
  // In the URL, so a reload and the back button keep the filter.
  const [params, setParams] = useSearchParams();
  const train = params.get('train') ?? '';
  const complaints = params.get('complaints') === 'true';

  function handleSubmit(event) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setParams(
      [...values].filter(([, value]) => value.trim()),
      { replace: true },
    );
  }

  const filter = new URLSearchParams({
    ...(train && { train }),
    ...(complaints && { complaints: 'true' }),
  }).toString();

  return (
    <>
      <PageHeading>Passenger feedback</PageHeading>
      <p className="mt-2">
        The newest first. Other people see only the average stars of a train.
      </p>
      {/* key: after the back button, the fields show the filter of the URL. */}
      <form
        key={filter}
        onSubmit={handleSubmit}
        className="mt-4 rounded-lg border border-slate-300 bg-white p-4 pt-0"
      >
        <TextField
          label="Train number (not required)"
          name="train"
          inputMode="numeric"
          pattern="[1-9][0-9]{0,4}"
          title="A train number, for example 701"
          required={false}
          defaultValue={train}
        />
        <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-3">
          <input
            type="checkbox"
            name="complaints"
            value="true"
            defaultChecked={complaints}
            className="size-5 accent-emerald-800"
          />
          Only with a complaint
        </label>
        <button className="mt-2 min-h-11 w-full cursor-pointer rounded-md bg-emerald-800 px-6 py-2 font-medium text-white hover:bg-emerald-900 sm:w-auto">
          Show
        </button>
      </form>
      <PagedList
        key={`list ${filter}`}
        path="/admin/feedback"
        filter={filter}
        name="feedback"
        emptyText="No feedback found."
        renderRow={(feedback) => (
          <FeedbackRow key={feedback.id} feedback={feedback} />
        )}
      />
    </>
  );
}
