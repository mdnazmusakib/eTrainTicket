/*
 * Task 39, step 1 (2026-12-17): the short menu
 * Study snapshot: not maintained, not imported by the app.
 */
import { Suspense, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router';

import Loading from './Loading';
import PageErrorBoundary from './PageErrorBoundary';
import UserMenu from './UserMenu';

export default function Layout() {
  const { pathname } = useLocation();
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <header className="bg-emerald-800 text-white print:hidden">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between px-4 py-2">
          <Link to="/" className="text-xl font-bold">
            eTrainTicket
          </Link>
          <button
            type="button"
            aria-expanded={isMenuOpen}
            onClick={() => setIsMenuOpen(!isMenuOpen)}
            className="rounded-md border border-white px-4 py-2 lg:hidden"
          >
            Menu
          </button>
          <nav
            className={`${isMenuOpen ? 'flex' : 'hidden'} w-full flex-col lg:flex lg:w-auto lg:flex-row lg:items-center lg:gap-4`}
          >
            <Link to="/trains" className="py-2">
              Train information
            </Link>
            <Link to="/verify-ticket" className="py-2">
              Verify ticket
            </Link>
            <UserMenu />
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">
        <PageErrorBoundary path={pathname}>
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
