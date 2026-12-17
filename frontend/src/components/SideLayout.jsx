/**
 * The main part, and a smaller part beside it on a computer. On a phone, the
 * smaller part comes below.
 *
 * WHY "contents" for the phone: a StickyBar stays at the bottom only inside of
 * its parent. With "contents", the two boxes around it do not count, so its parent
 * is the whole area with the seats. From "lg" on, they are normal boxes again, and
 * the inner one stays visible while people scroll.
 *
 * @param {object} props
 * @param {import('react').ReactNode} props.side
 * @param {import('react').ReactNode} props.children
 */
export default function SideLayout({ side, children }) {
  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-6">
      <div>{children}</div>
      <div className="contents lg:block">
        <div className="contents lg:sticky lg:top-0 lg:block">{side}</div>
      </div>
    </div>
  );
}
