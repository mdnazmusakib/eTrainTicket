import { useState } from 'react';

import EyeIcon from './EyeIcon';
import TextField from './TextField';

/**
 * A field for a password, with an eye button that shows the typed letters. It is
 * hidden at the start, so nobody behind the user can read it.
 *
 * @param {object} props - The same as for TextField, without "type".
 * @param {string} props.label - Also part of the button's name, because a form
 *   can have two passwords.
 */
export default function PasswordField({ label, ...fieldProps }) {
  const [isShown, setIsShown] = useState(false);

  return (
    <TextField
      {...fieldProps}
      label={label}
      type={isShown ? 'text' : 'password'}
      // For the time as normal text: no capital letter on a phone, and no
      // spelling check, which can send the text to a server of the browser.
      autoCapitalize="none"
      spellCheck={false}
    >
      {/* Without type="button", a click would send the form. */}
      <button
        type="button"
        aria-label={`${isShown ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
        onClick={() => setIsShown(!isShown)}
        className="absolute inset-y-0 right-0 flex w-11 cursor-pointer items-center justify-center rounded-md text-slate-600 hover:text-slate-900"
      >
        <EyeIcon isCrossed={isShown} />
      </button>
    </TextField>
  );
}
