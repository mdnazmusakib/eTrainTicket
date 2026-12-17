import { useId } from 'react';

/** @param {{ title: string, children: import('react').ReactNode }} props */
export default function Section({ title, children }) {
  const id = useId();

  return (
    <section
      aria-labelledby={id}
      className="mt-6 rounded-md border border-slate-300 bg-white p-4"
    >
      <h2 id={id} className="text-lg font-bold">
        {title}
      </h2>
      {children}
    </section>
  );
}
