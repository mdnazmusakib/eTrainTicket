import { useState } from 'react';
import { Link, useNavigate } from 'react-router';

import LoadState from '../../components/LoadState';
import TextField from '../../components/TextField';
import { useApi } from '../../hooks/useApi';
import { findTrains } from './findTrains';

const MAX_SUGGESTIONS = 8;

function getMessage(count, isSent) {
  if (count === 0) {
    return 'No train has this name or number.';
  }
  if (count > MAX_SUGGESTIONS) {
    return `${count} trains found. Type more to see fewer.`;
  }
  // After a click on the button: which one of these does the user want?
  return isSent && count > 1 ? 'Please choose one train.' : `${count} found.`;
}

/** One field for the name or the number, with suggestions below it. */
export default function TrainSearch() {
  const { data, error } = useApi('/trains');
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [isSent, setIsSent] = useState(false);

  const found = findTrains(data?.trains ?? [], text);

  function handleSubmit(event) {
    event.preventDefault();
    if (found.length === 1) {
      setText('');
      navigate(`/trains/${found[0].number}`);
    } else {
      setIsSent(true);
    }
  }

  if (!data) {
    return <LoadState error={error} />;
  }
  return (
    <form
      onSubmit={handleSubmit}
      className="mt-4 rounded-xl border border-slate-300 bg-white p-4 shadow-sm sm:p-6"
    >
      <div className="sm:flex sm:items-start sm:gap-3">
        <div className="-mt-4 flex-1">
          <TextField
            label="Train name or number"
            hint="For example 701, Subarna or সুবর্ণ"
            autoComplete="off"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setIsSent(false);
            }}
          />
        </div>
        <button className="mt-3 min-h-11 w-full cursor-pointer rounded-md bg-emerald-800 px-6 font-medium text-white hover:bg-emerald-900 sm:mt-7 sm:w-auto">
          Show train
        </button>
      </div>
      {text.trim() && (
        <>
          <p role="status" className="mt-3 text-sm text-slate-600">
            {getMessage(found.length, isSent)}
          </p>
          <ul className="mt-1 divide-y divide-slate-200">
            {found
              .slice(0, MAX_SUGGESTIONS)
              .map(({ number, nameEn, nameBn }) => (
                <li key={number}>
                  <Link
                    to={`/trains/${number}`}
                    onClick={() => setText('')}
                    className="flex min-h-11 flex-wrap items-center gap-x-3 rounded px-2 py-2 hover:bg-emerald-50"
                  >
                    <span className="w-12 font-bold text-emerald-800 tabular-nums">
                      {number}
                    </span>
                    <span className="font-medium">{nameEn}</span>
                    <span lang="bn" className="text-slate-600">
                      {nameBn}
                    </span>
                  </Link>
                </li>
              ))}
          </ul>
        </>
      )}
    </form>
  );
}
