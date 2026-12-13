import BackendStatus from './BackendStatus';

/** The first page a visitor sees. */
export default function HomePage() {
  return (
    <>
      <h1 className="text-2xl font-bold">Train tickets, made simple</h1>
      <p className="mt-2">Search and booking will appear here soon.</p>
      <BackendStatus />
    </>
  );
}
