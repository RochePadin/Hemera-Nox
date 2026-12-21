import {
  paymentLabels,
  paymentMethods,
  type PaymentMethod,
} from "@/contracts/commerce";

export function PaymentChoice({
  method,
  onChange,
  disabled,
}: {
  method: PaymentMethod | null;
  onChange: (value: PaymentMethod) => void;
  disabled: boolean;
}) {
  return (
    <fieldset className="simulation payment-methods" disabled={disabled}>
      <legend>Choose a simulated payment method</legend>
      {paymentMethods.map((value) => (
        <label key={value}>
          <input
            type="radio"
            name="method"
            required
            checked={method === value}
            onChange={() => onChange(value)}
          />
          {paymentLabels[value]}
        </label>
      ))}
    </fieldset>
  );
}
