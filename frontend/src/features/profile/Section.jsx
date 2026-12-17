import { useId } from 'react';

import Card from '../../components/Card';

/** @param {{ title: string, children: import('react').ReactNode }} props */
export default function Section({ title, children }) {
  const id = useId();

  return (
    <Card as="section" aria-labelledby={id} className="mt-4">
      <h2 id={id} className="text-lg font-bold">
        {title}
      </h2>
      {children}
    </Card>
  );
}
