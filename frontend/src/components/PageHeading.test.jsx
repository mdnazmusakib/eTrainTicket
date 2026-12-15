import { useState } from 'react';

import { fireEvent, render, screen } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router';

import { createList } from '../../tests/bookingData';
import {
  RAHIM,
  asGuest,
  asUser,
  clickLink,
  heading,
  open,
} from '../../tests/openApp';
import PageHeading from './PageHeading';

const realFetch = global.fetch;

afterEach(() => {
  global.fetch = realFetch;
});

const asRahim = {
  ...asUser(RAHIM),
  'GET /bookings': () => [200, createList()],
  'GET /recent-searches': () => [200, { searches: [] }],
};

/** A page that shows another heading after a click, like the email page. */
function TwoSteps() {
  const [step, setStep] = useState(1);

  return (
    <>
      <PageHeading key={step}>Step {step}</PageHeading>
      <button onClick={() => setStep(2)}>Stays</button>
      {step === 1 && <button onClick={() => setStep(2)}>Goes away</button>}
    </>
  );
}

describe('the heading of a page', () => {
  it.each([
    ['/', 'Train tickets, made simple'],
    ['/bookings', 'My bookings'],
    ['/profile', 'Your profile'],
    ['/trains', 'Train information'],
    ['/verify-ticket', 'Verify ticket'],
    ['/nothing', 'Page not found'],
  ])('%s has its own title in the browser tab', async (url, title) => {
    open(url, asRahim);

    await heading(title);

    expect(document.title).toBe(`${title} - eTrainTicket`);
  });

  it('gets the focus after a click on a link, so a screen reader reads it', async () => {
    open('/', asRahim);
    const link = await screen.findByRole('link', { name: 'My bookings' });
    link.focus();

    fireEvent.click(link);

    expect(await heading('My bookings')).toHaveFocus();
  });

  it.each([
    ['stays at a button that is still there', 'Stays', 'Stays'],
    ['moves to the new heading when the button is gone', 'Goes away', 'Step 2'],
  ])('in one visit, the focus %s', (_, button, focused) => {
    render(
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<Link to="/next">Next</Link>} />
          <Route path="/next" element={<TwoSteps />} />
        </Routes>
      </MemoryRouter>,
    );
    clickLink('Next');
    const clicked = screen.getByRole('button', { name: button });
    clicked.focus();

    fireEvent.click(clicked);

    expect(screen.getByRole('heading', { name: 'Step 2' })).toBeVisible();
    expect(screen.getByText(focused)).toHaveFocus();
  });

  it('does not take the focus when the website opens', async () => {
    open('/trains', asGuest);

    expect(await heading('Train information')).not.toHaveFocus();
    expect(document.body).toHaveFocus();
  });

  it('gets the focus again on the way back', async () => {
    open('/', asRahim);
    await screen.findByRole('link', { name: 'My bookings' });

    clickLink('My bookings');
    await heading('My bookings');
    clickLink('eTrainTicket');

    expect(await heading('Train tickets, made simple')).toHaveFocus();
  });
});
