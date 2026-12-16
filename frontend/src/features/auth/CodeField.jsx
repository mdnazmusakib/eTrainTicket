import TextField from '../../components/TextField';

/** @param {{ error?: string, defaultValue?: string, autoFocus?: boolean }} props */
export default function CodeField(props) {
  return (
    <TextField
      label="Code"
      name="code"
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="[0-9]{6}"
      title="6 digits"
      {...props}
    />
  );
}
