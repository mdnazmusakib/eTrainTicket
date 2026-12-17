import { useId, useState } from 'react';

import StarIcon from '../../components/StarIcon';
import { STAR_TEXT, countStars } from './starText';

/**
 * Five stars to choose from.
 *
 * WHY radio buttons under the pictures: the arrow keys, screen readers and the
 * form then work without any code of ours.
 *
 * @param {{ error?: string }} props
 */
export default function StarPicker({ error }) {
  const id = useId();
  const [stars, setStars] = useState(0);

  return (
    <fieldset className="mt-4" aria-describedby={`${id}-note`}>
      <legend className="font-medium">Your rating</legend>
      <div className="mt-1 flex">
        {Object.entries(STAR_TEXT).map(([value, text]) => (
          <label
            key={value}
            className="cursor-pointer rounded-md p-1.5 has-focus-visible:outline-2 has-focus-visible:outline-emerald-800"
          >
            <input
              type="radio"
              name="stars"
              value={value}
              checked={stars === Number(value)}
              onChange={() => setStars(Number(value))}
              className="sr-only"
            />
            <span className="sr-only">
              {countStars(Number(value))}: {text}
            </span>
            <StarIcon isFull={Number(value) <= stars} className="size-8" />
          </label>
        ))}
      </div>
      <p
        id={`${id}-note`}
        className={`mt-1 text-sm ${error ? 'text-red-700' : 'text-slate-600'}`}
      >
        {error ??
          (stars
            ? `${countStars(stars)}: ${STAR_TEXT[stars]}`
            : 'Everybody sees only the average of all passengers.')}
      </p>
    </fieldset>
  );
}
