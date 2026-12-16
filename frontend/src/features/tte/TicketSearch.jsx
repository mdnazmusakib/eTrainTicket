import { useState } from 'react';

import { findTicketOnTrain } from '../../api/tte.api';
import SubmitForm from '../../components/SubmitForm';
import TextField from '../../components/TextField';
import { useSubmit } from '../../hooks/useSubmit';
import { cleanPnr } from '../../lib/pnr';
import Passenger from './Passenger';
import { CARD } from './look';

/** @returns {{ text: string, color: string }} may this passenger be on the train now? */
function getVerdict({ isValid, isOnTrain }) {
  if (!isValid) {
    return { text: 'Not valid: cancelled or not paid', color: 'text-red-800' };
  }
  return isOnTrain
    ? { text: 'Valid on the train now', color: 'text-emerald-800' }
    : {
        text: 'Real ticket, but not for this part of the route',
        color: 'text-amber-900',
      };
}

/**
 * Finds the ticket of a passenger by the PNR (R1.10).
 *
 * @param {{ tripId: number, nameOf: (code: string) => string }} props
 */
export default function TicketSearch({ tripId, nameOf }) {
  const [ticket, setTicket] = useState(null);
  const form = useSubmit(async ({ pnr }) => {
    setTicket(null);
    setTicket((await findTicketOnTrain(tripId, cleanPnr(pnr))).ticket);
  });
  const verdict = ticket && getVerdict(ticket);

  return (
    <section>
      <h2 className="mt-8 text-lg font-bold">Check a ticket</h2>
      <SubmitForm form={form} button="Find ticket">
        <TextField
          label="PNR"
          name="pnr"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          hint="10 letters and numbers, for example K7M2XW9QTB"
          error={form.fieldErrors.pnr}
        />
      </SubmitForm>
      {ticket && (
        <div role="status" className={CARD}>
          <p className={`font-bold ${verdict.color}`}>{verdict.text}</p>
          <Passenger passenger={ticket.passenger} />
          <p className="mt-1">
            {ticket.places.join(', ')}. {nameOf(ticket.from)} to{' '}
            {nameOf(ticket.to)}
          </p>
        </div>
      )}
    </section>
  );
}
