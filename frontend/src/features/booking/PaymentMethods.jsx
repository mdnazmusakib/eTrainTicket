import { PROVIDER_TEXT } from './bookingText';

/**
 * Where the user wants to pay (R10.1). Real radio buttons, so the arrow keys and
 * screen readers work without extra code.
 *
 * @param {object} props
 * @param {string[]} props.providers - from the server: only companies with settings
 * @param {string[]} props.unavailable - the ones that do not answer right now, never all
 * @param {string} props.selected
 * @param {(provider: string) => void} props.onSelect
 * @param {boolean} props.isDisabled
 */
export default function PaymentMethods({
  providers,
  unavailable,
  selected,
  onSelect,
  isDisabled,
}) {
  return (
    <fieldset disabled={isDisabled} className="mt-6">
      <legend className="text-lg font-bold">Pay with</legend>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        {providers.map((provider) => {
          const { name, text } = PROVIDER_TEXT[provider];
          const isDown = unavailable.includes(provider);

          return (
            <label
              key={provider}
              className={`flex min-h-11 items-start gap-3 rounded-lg border-2 border-slate-300 p-4 ${isDown ? 'cursor-not-allowed bg-slate-100' : 'cursor-pointer bg-white'} has-checked:border-emerald-800 has-checked:bg-emerald-50 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-emerald-800`}
            >
              <input
                type="radio"
                name="provider"
                value={provider}
                checked={provider === selected}
                disabled={isDown}
                onChange={() => onSelect(provider)}
                className="mt-1 size-4 shrink-0 accent-emerald-800"
              />
              <span>
                <span className="block font-medium">{name}</span>
                <span className="block text-sm text-slate-600">
                  {isDown ? 'Not available right now' : text}
                </span>
              </span>
            </label>
          );
        })}
      </div>
      <p className="mt-2 text-sm text-slate-600">
        Practice only: no real money is taken. Never type the number of a real
        card.
      </p>
    </fieldset>
  );
}
