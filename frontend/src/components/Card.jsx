/**
 * A white box for things that belong together. Never put a card in a card.
 *
 * @param {object} props - All other props go to the element.
 * @param {'div' | 'section' | 'li' | 'form'} [props.as]
 * @param {string} [props.className] - only for the place: margin and width
 */
export default function Card({
  as: Element = 'div',
  className = '',
  ...props
}) {
  return (
    <Element
      className={`rounded-lg border border-line bg-white p-4 sm:p-6 ${className}`}
      {...props}
    />
  );
}
