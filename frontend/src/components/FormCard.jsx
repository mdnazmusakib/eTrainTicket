import Card from './Card';

/**
 * A card that starts with a form field. Every field has a space above it, so -mt-4
 * takes it away from the first one. Without this, the card would look too empty at
 * the top.
 *
 * @param {Parameters<typeof Card>[0]} props
 */
export default function FormCard({ children, ...props }) {
  return (
    <Card {...props}>
      <div className="-mt-4">{children}</div>
    </Card>
  );
}
