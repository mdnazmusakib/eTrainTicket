import { Suspense } from 'react';
import { Outlet, useLocation } from 'react-router';

import Header from './Header';
import Loading from './Loading';
import PageErrorBoundary from './PageErrorBoundary';

/** Header and footer shared by every page. The current page appears at <Outlet />. */
export default function Layout() {
  const { pathname } = useLocation();

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <Header />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">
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
