/** @param {{ title: string }} props */
export default function ComingSoonPage({ title }) {
  return (
    <>
      <h1 className="text-2xl font-bold">{title}</h1>
      <p className="mt-2">This page is coming later.</p>
    </>
  );
}
