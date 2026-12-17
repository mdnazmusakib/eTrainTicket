import { useEffect, useRef, useState } from 'react';

import { useSubmit } from '../hooks/useSubmit';
import Button from './Button';
import Notice from './Notice';
import SubmitForm from './SubmitForm';

/**
 * A button for something that nobody can undo. The first click only asks.
 *
 * @param {object} props
 * @param {string} props.button
 * @param {string} props.question - what will happen
 * @param {string} props.yes
 * @param {() => Promise<void>} props.onConfirm - its error is shown here
 */
export default function ConfirmButton({ button, question, yes, onConfirm }) {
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
      <Button onClick={() => setIsAsking(true)} className="mt-3 w-full">
        {button}
      </Button>
    );
  }
  return (
    <Notice tone="warning" className="mt-3">
      <p ref={questionRef} tabIndex={-1} className="font-medium outline-none">
        {question}
      </p>
      <SubmitForm form={form} button={yes} />
      <Button
        look="quiet"
        disabled={form.isSending}
        onClick={() => setIsAsking(false)}
        className="mt-3 w-full"
      >
        No, go back
      </Button>
    </Notice>
  );
}
