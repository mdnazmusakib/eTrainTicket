import { Link } from 'react-router';
import PageHeading from '../../components/PageHeading';

/** Shown for every URL that has no page. */
export default function NotFoundPage() {
  return (
    <>
      <PageHeading>Page not found</PageHeading>
      <p className="mt-2">This address does not exist.</p>
      <Link to="/" className="mt-4 inline-block text-emerald-800 underline">
        Back to the home page
      </Link>
    </>
  );
}
