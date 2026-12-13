import { Link, Outlet } from 'react-router';

/** Header and footer shared by every page. The current page appears at <Outlet />. */
export default function Layout() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <header className="bg-emerald-800 text-white">
        <div className="mx-auto max-w-4xl px-4 py-4">
          <Link to="/" className="text-xl font-bold">
            eTrainTicket
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8">
        <Outlet />
      </main>

      <footer className="px-4 py-4 text-center text-sm text-slate-600">
        Educational simulation. Not an official Bangladesh Railway service.
      </footer>
    </div>
  );
}
