import { useState } from 'react';
import { useLocation, useParams } from 'react-router';

import { sendFeedback } from '../../api/feedback.api';
import { authorizedRequest } from '../../api/session';
import BrokenLink from '../../components/BrokenLink';
import FormCard from '../../components/FormCard';
import LoadState from '../../components/LoadState';
import PageHeading from '../../components/PageHeading';
import SubmitForm from '../../components/SubmitForm';
import TextField from '../../components/TextField';
import TextLink from '../../components/TextLink';
import { useApi } from '../../hooks/useApi';
import { useSubmit } from '../../hooks/useSubmit';
import { formatDay, toDhakaDay } from '../../lib/dates';
import { useNames } from '../search/useNames';
import StarPicker from './StarPicker';
import { countStars } from './starText';

/** The same limit as in the backend. */
const MAX_LETTERS = 1000;

const TEXT_INPUT = { rows: 4, maxLength: MAX_LETTERS, required: false };

/** Why there is no form (BR-27). */
const NO_FORM = {
  NONE: {
    title: 'There is nothing to rate',
    text: 'You can rate only a paid journey.',
  },
  TOO_EARLY: {
    title: 'Your journey is not over yet',
    text: 'You can rate it after the arrival. We will send you an email.',
  },
  CLOSED: {
    title: 'It is too late to rate this journey',
    text: 'A journey can be rated for 30 days after the arrival.',
  },
};

function Thanks({ stars, isNew }) {
  return (
    <>
      {/* The clicked button is gone, also when the page came from the email. */}
      <PageHeading takesFocus={isNew}>Thank you for your feedback</PageHeading>
      <p className="mt-2">
        {stars
          ? `You gave ${countStars(stars)}.`
          : 'We have saved what you wrote.'}{' '}
        It helps us and other passengers.
      </p>
      <TextLink to="/bookings" className="mt-2">
        My bookings
      </TextLink>
    </>
  );
}

/**
 * One form for stars and complaints, because each booking has one feedback.
 * After "Make a complaint", the complaint is the first field.
 */
function FeedbackForm({ booking, names, onSent }) {
  const { id, trip, departureAt } = booking;
  const isComplaint = useLocation().hash === '#complaint';
  const form = useSubmit(async ({ stars, review, complaint }) =>
    onSent(
      await sendFeedback(id, {
        // Without a chosen star, the form has no such value.
        stars: stars && Number(stars),
        review,
        complaint,
      }),
    ),
  );

  const complaintField = (
    <TextField
      {...TEXT_INPUT}
      name="complaint"
      label="Complaint (not required)"
      hint="What went wrong? Only our team can read it."
      error={form.fieldErrors.complaint}
    />
  );

  return (
    <div className="mx-auto max-w-md">
      <PageHeading>
        {isComplaint ? 'Make a complaint' : 'How was your journey?'}
      </PageHeading>
      <p className="mt-2">
        {trip.train.nameEn} ({trip.train.number}), {names.from} to {names.to},{' '}
        {formatDay(toDhakaDay(new Date(departureAt)))}
      </p>
      <FormCard className="mt-4">
        <SubmitForm form={form} button="Send feedback">
          {isComplaint && complaintField}
          <StarPicker error={form.fieldErrors.stars} />
          <TextField
            {...TEXT_INPUT}
            name="review"
            label="Review (not required)"
            hint="What was good? Only our team can read it."
            error={form.fieldErrors.review}
          />
          {!isComplaint && complaintField}
          <p className="mt-4 text-sm text-slate-700">
            You can send it only once, and you cannot change it later.
          </p>
        </SubmitForm>
      </FormCard>
    </div>
  );
}

/** The page behind the link in the feedback email (R11.3). */
export default function FeedbackPage() {
  const { id } = useParams();
  // People can change the URL.
  const isNumber = /^[1-9]\d{0,9}$/.test(id);
  const { data, error, reload } = useApi(
    isNumber ? `/bookings/${id}` : null,
    authorizedRequest,
  );
  const { names, error: namesError } = useNames();
  const [sent, setSent] = useState(null);

  if (!isNumber) {
    return <BrokenLink />;
  }
  if (!data && [400, 404].includes(error?.status)) {
    return (
      <BrokenLink
        title="This link does not work"
        // The email may be opened with the account of somebody else.
        text="There is no such booking in this account."
      />
    );
  }
  if (!data || !names) {
    return <LoadState error={error ?? namesError} onRetry={error && reload} />;
  }

  const booking = sent ?? data.booking;
  const { phase, stars } = booking.feedback;
  if (phase === 'DONE') {
    return <Thanks stars={stars} isNew={Boolean(sent)} />;
  }
  if (phase !== 'OPEN') {
    return <BrokenLink {...NO_FORM[phase]} />;
  }
  return (
    <FeedbackForm booking={booking} names={names(booking)} onSent={setSent} />
  );
}
