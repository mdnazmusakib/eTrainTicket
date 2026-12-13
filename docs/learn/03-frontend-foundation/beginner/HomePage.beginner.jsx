// Task 3: frontend foundation (2026-12-13).
// Study snapshot, not maintained, not imported by the app.
// It was src/features/home/HomePage.jsx and passed the same page tests.

import { useEffect, useState } from 'react';

export default function HomePage() {
  const [status, setStatus] = useState('loading');

  useEffect(() => {
    async function checkBackend() {
      try {
        const response = await fetch('/api/health');

        if (!response.ok) {
          setStatus('offline');
          return;
        }

        const data = await response.json();

        if (data.status === 'ok') {
          setStatus('online');
        } else {
          setStatus('offline');
        }
      } catch {
        setStatus('offline');
      }
    }

    checkBackend();
  }, []);

  let statusText = 'Backend: checking...';
  if (status === 'online') {
    statusText = 'Backend: online';
  }
  if (status === 'offline') {
    statusText = 'Backend: offline';
  }

  return (
    <>
      <h1 className="text-2xl font-bold">Train tickets, made simple</h1>
      <p className="mt-2">Search and booking will appear here soon.</p>
      <p role="status" className="mt-6 font-medium">
        {statusText}
      </p>
    </>
  );
}
