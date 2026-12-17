import { useEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router';

/**
 * The last visit that got the focus. WHY outside of the component: a page can
 * show a new heading in the same visit, for example "Your email is verified".
 */
let focusedVisit = null;

/**
 * The h1 of a page. Use it exactly once on every page.
 *
 * WHY: in a normal website, every click loads a new page, and a screen reader
 * reads its title. Here, React only changes a part of the page, and nobody tells
 * the screen reader. So this component sets the title of the browser tab, and
 * moves the focus to the new heading, which is then read aloud.
 *
 * @param {object} props
 * @param {string} [props.title] - for the browser tab, when it says more than the heading
 * @param {string} [props.className]
 * @param {boolean} [props.takesFocus] - for a heading that comes after a click, when the website was opened with this page
 * @param {import('react').ReactNode} props.children
 */
export default function PageHeading({
  title,
  className = 'text-2xl font-bold',
  takesFocus = false,
  children,
}) {
  const heading = useRef(null);
  const { key } = useLocation();
  const navigationType = useNavigationType();

  useEffect(() => {
    document.title = `${title ?? heading.current.textContent} - eTrainTicket`;
  });

  useEffect(() => {
    // "default" = the website has just opened. The browser does the work then.
    if (key === 'default' && !takesFocus) {
      return;
    }
    // In the same visit, the focus stays where the user is. But when the clicked
    // button is gone, the focus is nowhere (body), so the heading takes it.
    if (key === focusedVisit && document.activeElement !== document.body) {
      return;
    }
    focusedVisit = key;
    // "POP" = the back button. The browser goes to the old place on the page.
    heading.current.focus({ preventScroll: navigationType === 'POP' });
    // Only when the heading appears. A new day in the search keeps it, and the
    // focus stays on the button.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    // -1: the code can set the focus, but the Tab key does not stop here.
    <h1 ref={heading} tabIndex={-1} className={className}>
      {children}
    </h1>
  );
}
