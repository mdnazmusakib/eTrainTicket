import { useState } from 'react';
import { Link } from 'react-router';

import LoadState from '../../components/LoadState';
import TextField from '../../components/TextField';
import { useApi } from '../../hooks/useApi';

/** All trains, with a field to find one by name or number. */
export default function TrainListPage() {
  const { data, error } = useApi('/trains');
  const [text, setText] = useState('');

  const wanted = text.trim().toLowerCase();
  const trains = data?.trains.filter(({ number, nameEn, nameBn }) =>
    `${number} ${nameEn} ${nameBn}`.toLowerCase().includes(wanted),
  );

  return (
    <>
      <h1 className="text-2xl font-bold">Trains</h1>
      <div className="max-w-md">
        <TextField
          label="Train name or number"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </div>
      {!trains && <LoadState error={error} />}
      {trains?.length === 0 && (
        <p className="mt-4">No train has this name or number.</p>
      )}
      <ul className="mt-4">
        {trains?.map(({ number, nameEn, nameBn }) => (
          <li key={number} className="border-b border-slate-300 py-2">
            <Link
              to={`/trains/${number}`}
              className="text-emerald-800 underline"
            >
              {nameEn} ({number})
            </Link>{' '}
            <span lang="bn">{nameBn}</span>
          </li>
        ))}
      </ul>
    </>
  );
}
