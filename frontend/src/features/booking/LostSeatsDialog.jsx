import { useEffect, useRef } from 'react';

import { countSeats } from './bookingText';

/**
 * Somebody else has taken seats that this user had chosen. The user decides what
 * happens with the others (Sakib, 2026-12-15).
 *
 * @param {object} props
 * @param {import('./seatSelection').ChosenSeat[]} props.lost
 * @param {import('./seatSelection').ChosenSeat[]} props.free - Chosen, and still free.
 * @param {() => void} props.onContinue - Holds the others now.
 * @param {() => void} props.onChooseAgain
 */
export default function LostSeatsDialog({
  lost,
  free,
  onContinue,
  onChooseAgain,
}) {
  const dialog = useRef(null);

  // WHY showModal, and not only "open": the browser then keeps the keyboard
  // inside the pop-up, and the page behind it cannot be used.
  useEffect(() => dialog.current.showModal(), []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="lost-seats-title"
      // The Esc key.
      onCancel={onChooseAgain}
      className="m-auto w-[min(92vw,26rem)] rounded-lg p-5 text-slate-900 shadow-xl backdrop:bg-slate-900/60"
    >
      <h2 id="lost-seats-title" className="text-lg font-bold">
        {lost.length === 1
          ? 'One of your seats is gone'
          : 'Some of your seats are gone'}
      </h2>
      <p className="mt-2">
        Somebody else was faster:{' '}
        <strong>{lost.map(({ label }) => label).join(', ')}</strong>
      </p>
      <p className="mt-2">
        {free.length === 0 ? (
          'You have no other chosen seats.'
        ) : (
          <>
            Still free for you:{' '}
            <strong>{free.map(({ label }) => label).join(', ')}</strong>
          </>
        )}
      </p>
      <div className="mt-5 flex flex-col gap-2">
        {free.length > 0 && (
          <button
            type="button"
            onClick={onContinue}
            className="min-h-11 cursor-pointer rounded-md bg-emerald-800 px-4 py-2 font-medium text-white"
          >
            Continue with the remaining {countSeats(free.length)}
          </button>
        )}
        <button
          type="button"
          onClick={onChooseAgain}
          className="min-h-11 cursor-pointer rounded-md border-2 border-emerald-800 px-4 py-2 font-medium text-emerald-800"
        >
          Select seats again
        </button>
      </div>
    </dialog>
  );
}
