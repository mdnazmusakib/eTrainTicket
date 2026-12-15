import { Link } from 'react-router';

import PageHeading from './PageHeading';

/**
 * For an address that people have changed, or that is too old.
 *
 * @param {object} props
 * @param {string} [props.title]
 * @param {string} [props.text]
 */
export default function BrokenLink({
  title = 'This link is not complete',
  text = 'A part of the address is missing or wrong.',
}) {
  return (
    <>
      <PageHeading>{title}</PageHeading>
      <p className="mt-2">{text}</p>
      <Link
        to="/"
        className="mt-2 inline-flex min-h-11 items-center text-emerald-800 underline"
      >
        Search for a train
      </Link>
    </>
  );
}
