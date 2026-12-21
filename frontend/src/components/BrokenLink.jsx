import PageHeading from './PageHeading';
import TextLink from './TextLink';

/**
 * For an address that people have changed, or that is too old.
 *
 * @param {object} props
 * @param {string} [props.title]
 * @param {string} [props.text]
 */
export default function BrokenLink({
  title = 'This link is not complete',
  text = 'A part of the address is missing or wrong.',
}) {
  return (
    <>
      <PageHeading>{title}</PageHeading>
      <p className="mt-2">{text}</p>
      <TextLink to="/" className="mt-2">
        Search for a train
      </TextLink>
    </>
  );
}
