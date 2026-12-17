/**
 * The next step, always visible: a bar at the bottom of a phone, and a card in
 * the SideLayout of a computer.
 */
export default function StickyBar({ children }) {
  return (
    <div className="sticky bottom-0 -mx-4 mt-6 flex min-h-20 items-center justify-between gap-4 border-t border-line bg-white px-4 py-3 lg:static lg:mx-0 lg:mt-4 lg:flex-col lg:items-stretch lg:rounded-lg lg:border lg:p-6">
      {children}
    </div>
  );
}
