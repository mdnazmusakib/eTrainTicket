import { fireEvent, render, screen } from '@testing-library/react';
import { Suspense, lazy } from 'react';
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router';

import PageErrorBoundary from './PageErrorBoundary';

/** Like the file of a page after a new version: it is gone. */
const GonePage = lazy(() => Promise.reject(new TypeError('Failed to fetch')));

function Frame() {
  return (
    <>
      <Link to="/good">Good page</Link>
      <PageErrorBoundary path={useLocation().pathname}>
        <Suspense fallback="Loading...">
          <Routes>
            <Route path="/gone" element={<GonePage />} />
            <Route path="/good" element={<p>It works</p>} />
          </Routes>
        </Suspense>
      </PageErrorBoundary>
    </>
  );
}

describe('a page that cannot be opened', () => {
  beforeEach(() => {
    // React also reports the error itself.
    jest.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <MemoryRouter initialEntries={['/gone']}>
        <Frame />
      </MemoryRouter>,
    );
  });

  afterEach(() => jest.restoreAllMocks());

  it('offers to reload, and not an empty screen', async () => {
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Maybe there is a new version of the website.',
    );
    expect(screen.getByRole('button', { name: 'Reload' })).toBeEnabled();
  });

  it('does not stay when the user goes to another page', async () => {
    await screen.findByRole('alert');

    fireEvent.click(screen.getByRole('link', { name: 'Good page' }));

    expect(await screen.findByText('It works')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
