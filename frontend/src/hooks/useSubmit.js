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
 * keep the errors.
 *
 * @param {(values: Record<string, string>) => Promise<void>} send
 * @returns {{
 *   handleSubmit: (event: import('react').FormEvent<HTMLFormElement>) => Promise<void>,
 *   isSending: boolean,
 *   message: string | null,
 *   fieldErrors: Record<string, string>,
 * }}
 */
export function useSubmit(send) {
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState(null);

  async function handleSubmit(event) {
    // Without this, the browser sends the form itself and reloads the page.
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));

    setIsSending(true);
    setError(null);
    try {
      await send(values);
    } catch (caught) {
      setError(caught);
    } finally {
      setIsSending(false);
    }
  }

  return {
    handleSubmit,
    isSending,
    message: error && toMessage(error),
    fieldErrors: error?.details ?? {},
  };
}
