import { useState, type ReactNode } from "react";
import { useBack } from "../lib/back";
import type { ConfirmMethod } from "../lib/reauth";
import { useFilteredTouches } from "../lib/useSecureScreen";

type ReviewControl = ReturnType<typeof useReviewStep>;

/** The review step's proof of the owner, shared by both Send screens. */
export function useReviewStep(
  working: boolean,
  onCancel: () => void,
  onConfirm: (method: ConfirmMethod, passphrase: string) => void,
) {
  // Send-time re-authentication (security report LOW/MED-3). Gone when this step
  // is left: the next review asks for it again.
  const [passphrase, setPassphrase] = useState("");
  // Which proof is in flight, so the right button reads "…waiting".
  const [pending, setPending] = useState<ConfirmMethod | null>(null);
  // An overlay must not pass taps through to Confirm (Android 9 to 11).
  useFilteredTouches();
  // Back is Cancel, but not while confirming: the payment would still go out.
  useBack(true, () => {
    if (!working) onCancel();
    return true;
  });

  const submit = (method: ConfirmMethod, secret: string) => {
    setPending(method);
    onConfirm(method, secret);
  };

  return { working, onCancel, passphrase, setPassphrase, pending, submit };
}

export function BiometricButton({ control }: { control: ReviewControl }) {
  const { working, pending, submit } = control;
  return (
    <button
      className="btn primary"
      disabled={working}
      onClick={() => submit("biometric", "")}
    >
      {working && pending === "biometric"
        ? "Waiting for biometric…"
        : "Confirm with biometrics"}
    </button>
  );
}

/** `children` is the hint under the field, if the screen has one. */
export function PassphraseField({ control, placeholder, children }: {
  control: ReviewControl;
  placeholder: string;
  children?: ReactNode;
}) {
  return (
    <div className="field">
      <label>Confirm passphrase</label>
      <input
        type="password"
        value={control.passphrase}
        onChange={(e) => control.setPassphrase(e.target.value)}
        placeholder={placeholder}
        autoCapitalize="none"
        autoCorrect="off"
        disabled={control.working}
      />
      {children}
    </div>
  );
}

export function ReviewButtons({ control, biometricReady }: { control: ReviewControl; biometricReady: boolean }) {
  const { working, onCancel, passphrase, pending, submit } = control;
  return (
    <div className="btn-row">
      <button className="btn ghost" onClick={onCancel} disabled={working}>
        Cancel
      </button>
      <button
        className={biometricReady ? "btn" : "btn primary"}
        onClick={() => submit("passphrase", passphrase)}
        disabled={working || passphrase.length === 0}
      >
        {working && pending === "passphrase" ? "Sending…" : "Confirm & send"}
      </button>
    </div>
  );
}
