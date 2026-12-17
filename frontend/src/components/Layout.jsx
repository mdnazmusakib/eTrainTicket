import { Suspense } from 'react';
import { Link, Outlet, useLocation } from 'react-router';

import Loading from './Loading';
import PageErrorBoundary from './PageErrorBoundary';
import UserMenu from './UserMenu';

/** Header and footer shared by every page. The current page appears at <Outlet />. */
export default function Layout() {
  const { pathname } = useLocation();

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <header className="bg-emerald-800 text-white print:hidden">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-4">
          <Link to="/" className="mr-auto text-xl font-bold">
            eTrainTicket
          </Link>
          <Link to="/trains" className="underline">
            Train information
          </Link>
          <Link to="/verify-ticket" className="underline">
            Verify ticket
          </Link>
          <UserMenu />
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8">
        <PageErrorBoundary path={pathname}>
          {/* While the file of a page is on its way. The header stays. */}
          <Suspense fallback={<Loading />}>
            <Outlet />
          </Suspense>
        </PageErrorBoundary>
      </main>

      <footer className="px-4 py-4 text-center text-sm text-slate-600">
        Educational simulation. Not an official Bangladesh Railway service.
      </footer>
    </div>
  );
}
