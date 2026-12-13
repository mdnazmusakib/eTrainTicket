import { Link } from 'react-router';

/** Shown for every URL that has no page. */
export default function NotFoundPage() {
  return (
    <>
      <h1 className="text-2xl font-bold">Page not found</h1>
      <p className="mt-2">This address does not exist.</p>
      <Link to="/" className="mt-4 inline-block text-emerald-800 underline">
        Back to the home page
      </Link>
    </>
  );
}
