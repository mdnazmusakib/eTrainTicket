import { Route, Routes } from 'react-router';

import Layout from '../components/Layout';
import HomePage from '../features/home/HomePage';
import NotFoundPage from '../features/notFound/NotFoundPage';

/** The route table: which page belongs to which URL. */
export default function AppRoutes() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        {/* "*" matches every URL that no other route matched. */}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
