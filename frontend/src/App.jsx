import { BrowserRouter } from 'react-router';

import AppRoutes from './routes/AppRoutes';

/**
 * Root component: the place for things the whole app needs.
 *
 * WHY the routes live in their own file: tests render AppRoutes inside a
 * MemoryRouter, so they can start at any URL without a real address bar.
 */
export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
