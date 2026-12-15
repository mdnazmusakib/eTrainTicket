import PageHeading from '../../components/PageHeading';

/** @param {{ title: string }} props */
export default function ComingSoonPage({ title }) {
  return (
    <>
      <PageHeading>{title}</PageHeading>
      <p className="mt-2">This page is coming later.</p>
    </>
  );
}
