import { useState } from 'react';

import { ApiError } from '../api/apiClient';

/** @param {Error} error */
function toMessage(error) {
  return error instanceof ApiError
    ? error.message
    : 'The server does not answer. Please try again.';
}

/**
 * The same steps for every form: send the values, block a second click, and
 * keep the result.
 *
 * @param {(values: Record<string, string>, formElement: HTMLFormElement) => Promise<void>} send
 * @returns {{
 *   handleSubmit: (event: import('react').FormEvent<HTMLFormElement>) => Promise<void>,
 *   isSending: boolean,
 *   isDone: boolean,
 *   message: string | null,
 *   fieldErrors: Record<string, string>,
 * }}
 */
export function useSubmit(send) {
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState(null);

  async function handleSubmit(event) {
    // Without this, the browser sends the form itself and reloads the page.
    event.preventDefault();
    const formElement = event.currentTarget;
    const values = Object.fromEntries(new FormData(formElement));

    setStatus('sending');
    setError(null);
    try {
      await send(values, formElement);
      setStatus('done');
    } catch (caught) {
      setError(caught);
      setStatus('idle');
    }
  }

  return {
    handleSubmit,
    isSending: status === 'sending',
    isDone: status === 'done',
    message: error && toMessage(error),
    fieldErrors: error?.details ?? {},
  };
}
