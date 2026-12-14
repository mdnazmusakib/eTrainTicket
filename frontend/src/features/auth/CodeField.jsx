import TextField from '../../components/TextField';

/** @param {{ error?: string }} props */
export default function CodeField({ error }) {
  return (
    <TextField
      label="Code"
      name="code"
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="[0-9]{6}"
      title="6 digits"
      error={error}
    />
  );
}
