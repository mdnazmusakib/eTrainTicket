import { useBackendHealth } from '../../hooks/useBackendHealth';

// WHY text as well as colour: some people cannot tell the colours apart.
const STATUS_VIEW = {
  loading: { text: 'Backend: checking...', colour: 'text-slate-600' },
  online: { text: 'Backend: online', colour: 'text-emerald-800' },
  offline: { text: 'Backend: offline', colour: 'text-red-700' },
};

/** Shows whether the backend is running. role="status" lets screen readers announce changes. */
export default function BackendStatus() {
  const { text, colour } = STATUS_VIEW[useBackendHealth()];

  return (
    <p role="status" className={`mt-6 font-medium ${colour}`}>
      {text}
    </p>
  );
}
