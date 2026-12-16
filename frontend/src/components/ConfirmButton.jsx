import { useEffect, useRef, useState } from 'react';

import { useSubmit } from '../hooks/useSubmit';
import SubmitForm from './SubmitForm';

/**
 * A button for something that nobody can undo. The first click only asks.
 *
 * @param {object} props
 * @param {string} props.button
 * @param {string} props.question - what will happen
 * @param {string} props.yes
 * @param {() => Promise<void>} props.onConfirm - its error is shown here
 * @param {boolean} [props.isDisabled]
 */
export default function ConfirmButton({
  button,
  question,
  yes,
  onConfirm,
  isDisabled = false,
}) {
  const [isAsking, setIsAsking] = useState(false);
  const questionRef = useRef(null);
  const form = useSubmit(onConfirm);

  // The first button is gone, so the keyboard needs a new place.
  useEffect(() => {
    if (isAsking) {
      questionRef.current.focus();
    }
  }, [isAsking]);

  if (!isAsking) {
    return (
      <button
        type="button"
        disabled={isDisabled}
        onClick={() => setIsAsking(true)}
        className="mt-3 min-h-11 w-full cursor-pointer rounded-md bg-emerald-800 px-4 py-2 font-medium text-white hover:bg-emerald-900 disabled:cursor-not-allowed disabled:bg-slate-500"
      >
        {button}
      </button>
    );
  }
  return (
    <div className="mt-3 rounded-md border-2 border-amber-600 bg-amber-50 p-3">
      <p ref={questionRef} tabIndex={-1} className="font-medium outline-none">
        {question}
      </p>
      <SubmitForm form={form} button={yes} />
      <button
        type="button"
        disabled={form.isSending}
        onClick={() => setIsAsking(false)}
        className="mt-3 min-h-11 w-full cursor-pointer rounded-md border border-slate-400 bg-white px-4 py-2 font-medium"
      >
        No, go back
      </button>
    </div>
  );
}
