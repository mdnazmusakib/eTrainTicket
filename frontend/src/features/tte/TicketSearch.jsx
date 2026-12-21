import { useState } from 'react';

import { findTicketsOnTrain } from '../../api/tte.api';
import Card from '../../components/Card';
import FormCard from '../../components/FormCard';
import SubmitForm from '../../components/SubmitForm';
import TextField from '../../components/TextField';
import { useSubmit } from '../../hooks/useSubmit';
import { cleanPnr } from '../../lib/pnr';
import GiveSeat from './GiveSeat';
import Passenger from './Passenger';

/** @returns {{ text: string, color: string }} may this passenger be on the train now? */
function getVerdict({ isValid, isOnTrain }) {
  if (!isValid) {
    return { text: 'Not valid: cancelled or not paid', color: 'text-red-800' };
  }
  return isOnTrain
    ? { text: 'Valid on the train now', color: 'text-brand' }
    : {
        text: 'Real ticket, but not for this part of the route',
        color: 'text-amber-900',
      };
}

/** A PNR always has letters, and an NID never has any. */
function toSearch(text) {
  const number = cleanPnr(text);

  return /^\d+$/.test(number) ? { nid: number } : { pnr: number };
}

/**
 * Finds the tickets of a passenger by the PNR or by the NID (R1.11). A passenger
 * without a seat can get one here.
 *
 * @param {{ giveSeat: { tripId: number, price: string, onSold: Function }, nameOf: (code: string) => string }} props
 */
export default function TicketSearch({ giveSeat, nameOf }) {
  const [tickets, setTickets] = useState([]);
  const form = useSubmit(async ({ number }) => {
    setTickets([]);
    const search = toSearch(number);
    setTickets((await findTicketsOnTrain(giveSeat.tripId, search)).tickets);
  });

  return (
    <section>
      <h2 className="mt-8 text-lg font-bold">Check a ticket</h2>
      <FormCard className="mt-3">
        <SubmitForm form={form} button="Find ticket">
          <TextField
            label="PNR or NID number"
            name="number"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            hint="PNR: 10 letters and numbers. NID: 10, 13 or 17 digits"
            error={form.fieldErrors.pnr ?? form.fieldErrors.nid}
          />
        </SubmitForm>
      </FormCard>
      {tickets.map((ticket) => {
        const verdict = getVerdict(ticket);
        const { bookingId, passenger, places, from, to } = ticket;
        const isStanding = ticket.canGetSeat || ticket.isPaying;

        return (
          <Card key={bookingId} role="status" className="mt-3">
            <p className={`font-bold ${verdict.color}`}>{verdict.text}</p>
            <Passenger passenger={passenger} />
            <p className="mt-1">
              {places.join(', ')}. {nameOf(from)} to {nameOf(to)}
            </p>
            {isStanding && (
              <GiveSeat
                {...giveSeat}
                ticket={ticket}
                toName={nameOf(to)}
                onSold={(...sale) => {
                  // This answer is old now.
                  setTickets([]);
                  giveSeat.onSold(...sale);
                }}
              />
            )}
          </Card>
        );
      })}
    </section>
  );
}
