import { useEffect, useRef } from 'react';

/**
 * Shows the code of a new account. WHY in the website: the app never sends a real
 * email (Sakib, 2026-12-16).
 *
 * @param {object} props
 * @param {string} props.code
 * @param {() => void} props.onUse - Puts the code into the form.
 * @param {() => void} props.onClose
 */
export default function CodeDialog({ code, onUse, onClose }) {
  const dialog = useRef(null);

  // WHY showModal: see LostSeatsDialog.jsx.
  useEffect(() => dialog.current.showModal(), []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="code-title"
      // The Esc key.
      onCancel={onClose}
      className="m-auto w-[min(92vw,26rem)] rounded-lg p-5 text-slate-900 shadow-xl backdrop:bg-slate-900/60"
    >
      <h2 id="code-title" className="text-lg font-bold">
        Your verification code
      </h2>
      <p className="mt-3 text-center text-3xl font-bold tracking-widest tabular-nums">
        {code}
      </p>
      <p className="mt-3">
        It works for 10 minutes. This is a learning project, so no real email is
        sent. You also find the code on the page “Emails”.
      </p>
      <div className="mt-5 flex flex-col gap-2">
        <button
          type="button"
          onClick={onUse}
          className="min-h-11 cursor-pointer rounded-md bg-emerald-800 px-4 py-2 font-medium text-white"
        >
          Use this code
        </button>
        <button
          type="button"
          onClick={onClose}
          className="min-h-11 cursor-pointer rounded-md border-2 border-emerald-800 px-4 py-2 font-medium text-emerald-800"
        >
          Close
        </button>
      </div>
    </dialog>
  );
}
