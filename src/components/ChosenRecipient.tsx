import type { RecipientControl } from "./RecipientField";

/** Step two of a payment: who step one settled on, whole. */
export default function ChosenRecipient({ control, onChange, disabled }: {
  control: RecipientControl;
  onChange: () => void;
  disabled: boolean;
}) {
  return (
    <div className="card tight send-to">
      <div className="grow">
        <div className="hint">To</div>
        {control.payingName && <div className="name">{control.payingName}</div>}
        <div className="address">{control.address}</div>
      </div>
      <button type="button" onClick={onChange} disabled={disabled}>
        Change
      </button>
    </div>
  );
}
