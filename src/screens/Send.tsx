import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { formatRxd, parseRxd, shortId } from "../lib/money";
import { recentRecipients } from "../lib/recent";
import { explorerTxUrl } from "../lib/explorer";
import { openExternalUrl } from "../lib/openUrl";
import { useFilteredTouches } from "../lib/useSecureScreen";
import { useBack } from "../lib/back";
import RecipientField, { RECIPIENT_CHANGED, useRecipient } from "../components/RecipientField";
import { Icon } from "../components/Icon";
import StepMarker from "../components/StepMarker";
import Scan from "./Scan";
import {
  biometricStatus,
  cancelBiometricPrompt,
  isBiometricCancellation,
} from "../lib/biometric";
import {
  confirmWithBiometric,
  confirmWithPassphrase,
  type ConfirmMethod,
} from "../lib/reauth";
import {
  BroadcastError,
  FEE_TIERS,
  MIN_FEE_RATE,
  broadcast,
  buildPayment,
  describePayment,
  maxSendable,
  type PaymentPlan,
  type ScanResult,
} from "../lib/wallet";
import { earlierPaymentSent, forgetUnsettled, markUnsettled } from "../lib/unsettled";
import type { Nav } from "../types";

export default function Send({ nav, initialTo }: { nav: Nav; initialTo?: string }) {
  const { session } = nav;
  const network = session.secrets.network;

  const [amount, setAmount] = useState("");
  const recipient = useRecipient({
    lookupsEnabled: nav.nameLookups,
    initialText: initialTo,
    onLinkAmount: (photons) => setAmount(formatRxd(photons, 8).replace(/,/g, "")),
  });
  const [scanning, setScanning] = useState(false);
  /** Which step of the form is in front; review lies on it for as long as there is a plan. */
  const [form, setForm] = useState<"who" | "amount">("who");
  /** Counts taps on Review. Another tap, or leaving step two, ends the one before. */
  const reviews = useRef(0);
  const [feeRate, setFeeRate] = useState<bigint>(MIN_FEE_RATE);
  const [plan, setPlan] = useState<PaymentPlan | null>(null);
  /** The name the plan pays, when its address came from one. */
  const [paidName, setPaidName] = useState<string | null>(null);
  const [txid, setTxid] = useState("");
  /** The txid shown is an earlier payment that turned out to have gone out. */
  const [recovered, setRecovered] = useState(false);
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const [linkError, setLinkError] = useState("");
  const [biometricReady, setBiometricReady] = useState(false);
  /** Review is looking the name up again. */
  const [checking, setChecking] = useState(false);
  const step = plan ? "review" : form;

  // The steps share one page: each starts at its top.
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [step]);

  // That message is about the text that was in To; it goes when the text changes.
  useEffect(() => {
    setError((e) => (e === RECIPIENT_CHANGED ? "" : e));
  }, [recipient.text]);

  // Is biometric confirmation on the table? The passphrase always is.
  useEffect(() => {
    let alive = true;
    biometricStatus()
      .then((status) => {
        if (alive) {
          setBiometricReady(
            status.platform === true && status.available && status.enrolled,
          );
        }
      })
      .catch(() => {
        /* biometrics are optional — the passphrase field is always there */
      });
    return () => {
      alive = false;
    };
  }, []);

  // Drop a prompt that is still open if this screen goes away mid-prompt.
  useEffect(() => {
    return () => {
      void cancelBiometricPrompt();
    };
  }, []);

  /** From step two back to step one, with everything typed kept. */
  function backToWho() {
    reviews.current += 1;
    setChecking(false);
    setError("");
    setForm("who");
  }

  async function review() {
    const tap = ++reviews.current;
    /** False once this review was given up: from then on it changes nothing on screen. */
    const wanted = () => tap === reviews.current;
    setError("");
    // A payment whose broadcast failed may have gone out anyway. Building another
    // now, from its change, would pay twice, so ask the server first.
    try {
      const earlier = await earlierPaymentSent(session.client, session.secrets);
      if (earlier) {
        // Said even if this review was given up: the check has now forgotten it.
        setRecovered(true);
        setTxid(earlier);
        void nav.refresh();
        return;
      }
    } catch (e) {
      if (!wanted()) return;
      setError(
        `Could not check whether your last payment went out: ${(e as Error).message}. Try again before sending another.`,
      );
      return;
    }
    if (!wanted()) return;
    const to = recipient.address;
    const paidName = recipient.payingName;
    if (!to) return;
    if (paidName) setChecking(true);
    const unchanged = await recipient.confirmUnchanged(wanted);
    if (!wanted()) return;
    setChecking(false);
    if (!unchanged) {
      // What it is now, and any warning about it, is on step one.
      setError(RECIPIENT_CHANGED);
      setForm("who");
      return;
    }
    try {
      const photons = parseRxd(amount);
      const built = buildPayment({
        scan: session.scan,
        to,
        amount: photons,
        feeRate,
        network,
      });
      setPlan(built);
      setPaidName(paidName);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function confirm(method: ConfirmMethod, passphrase: string) {
    if (!plan) return;
    setError("");
    setWorking(true);
    try {
      // Re-authenticate before moving funds (security report LOW/MED-3): an
      // unlocked session living in the JS heap must not, on its own, be
      // sufficient to authorise a payment. A biometric or the passphrase both
      // prove the person holding the phone is the owner.
      if (method === "biometric") {
        await confirmWithBiometric(session.secrets);
      } else {
        await confirmWithPassphrase(passphrase, session.secrets);
      }
    } catch (e) {
      // Backing out of the system prompt is not an error worth shouting about.
      const message = (e as Error).message || "Could not confirm this payment";
      setError(isBiometricCancellation(message) ? "" : message);
      setWorking(false);
      return;
    }
    try {
      const sent = await broadcast(session.client, plan);
      forgetUnsettled(session.secrets);
      setTxid(sent);
      setPlan(null);
      await nav.refresh();
    } catch (e) {
      if (e instanceof BroadcastError) {
        markUnsettled(session.secrets, e.txid);
        setError(
          `${e.message}. It may still have gone out: confirming again re-sends this same payment, which cannot be paid twice.`,
        );
      } else {
        setError((e as Error).message);
      }
    } finally {
      setWorking(false);
    }
  }

  function useMax() {
    setError("");
    const max = maxSendable(session.scan, feeRate);
    if (max > 0n) setAmount(formatRxd(max, 8).replace(/,/g, ""));
    else setError("Nothing spendable in this wallet");
  }

  // The form behind "Sent" is done with: Back is Close.
  useBack(!!txid, () => {
    nav.openTab("home");
    return true;
  });

  useBack(step === "amount" && !txid, () => {
    backToWho();
    return true;
  });

  if (txid) {
    return (
      <div className="app">
        <div className="topbar">
          <button className="icon-btn" aria-label="Close" onClick={() => nav.openTab("home")}>
            <Icon name="close" />
          </button>
          <h1>Sent</h1>
        </div>
        <div className="content">
          <div className="success-box">
            {recovered
              ? "Your earlier payment did go out. Nothing new was sent."
              : "Transaction broadcast to the Radiant network."}
          </div>
          <div className="card">
            <div className="balance-label">Transaction ID</div>
            <div className="address-box" style={{ textAlign: "left" }}>
              {txid}
            </div>
          </div>
          {explorerTxUrl(txid) && (
            <button
              className="btn"
              onClick={() => {
                const url = explorerTxUrl(txid);
                setLinkError("");
                if (url) void openExternalUrl(url).catch((e) => setLinkError((e as Error).message));
              }}
            >
              View on explorer <Icon name="external" size={16} />
            </button>
          )}
          {linkError && <div className="error">{linkError}</div>}
          <div className="hint">
            It can take a few minutes to confirm — Radiant targets a 5 minute
            block time. Your balance updates on its own once the network sees it.
          </div>
          <button className="btn primary" onClick={() => nav.openTab("home")}>
            Done
          </button>
        </div>
      </div>
    );
  }

  if (plan) {
    return (
      <ReviewStep
        plan={plan}
        paidName={paidName}
        scan={session.scan}
        working={working}
        error={error}
        biometricReady={biometricReady}
        onCancel={() => {
          void cancelBiometricPrompt();
          setPlan(null);
          setError("");
        }}
        onConfirm={confirm}
      />
    );
  }

  if (step === "who") {
    const recent = recentRecipients(nav.history);
    return (
      <div className="app">
        <div className="topbar">
          <button className="icon-btn" aria-label="Back" onClick={nav.back}>
            <Icon name="back" />
          </button>
          <h1>Send RXD</h1>
        </div>

        <div className="content send-step">
          <StepMarker step={1} />
          <RecipientField control={recipient} onScan={() => setScanning(true)} />
          {scanning && (
            <Scan
              onResult={(text) => {
                setScanning(false);
                recipient.setText(text);
              }}
              onClose={() => setScanning(false)}
            />
          )}

          {error && <div className="error">{error}</div>}

          {recent.length > 0 && (
            <div>
              <div className="section-title plain">Recent</div>
              <div id="recent-recipients">
                {recent.map((address) => (
                  <button
                    key={address}
                    type="button"
                    className="row row-button"
                    aria-label={`Pay ${address} again`}
                    onClick={() => recipient.setText(address)}
                  >
                    <div className="grow">
                      <div className="title">{shortId(address)}</div>
                    </div>
                    <span className="row-chevron" aria-hidden="true">
                      <Icon name="next" size={16} />
                    </span>
                  </button>
                ))}
              </div>
              <div className="hint">From your recent payments. Nothing extra is stored.</div>
            </div>
          )}

          <div className="spacer" />
          <button className="btn primary" disabled={!recipient.address} onClick={() => setForm("amount")}>
            Next
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="app">
      <div className="topbar">
        <button className="icon-btn" aria-label="Back" onClick={backToWho}>
          <Icon name="back" />
        </button>
        <h1>Send RXD</h1>
      </div>

      <div className="content send-step">
        <StepMarker step={2} />
        <div className="card tight send-to">
          <div className="grow">
            <div className="hint">To</div>
            {recipient.payingName && <div className="name">{recipient.payingName}</div>}
            <div className="address">{recipient.address}</div>
          </div>
          <button type="button" onClick={backToWho}>
            Change
          </button>
        </div>

        <div className="field">
          <label>Amount (RXD)</label>
          <input
            className="amount"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00000000"
            inputMode="decimal"
            autoCorrect="off"
          />
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <div className="hint">
              Available {formatRxd(session.scan.total, 8)} RXD
            </div>
            <button className="btn small ghost" onClick={useMax}>
              Max
            </button>
          </div>
        </div>

        <div className="field">
          <label>Network fee</label>
          <div className="btn-row">
            {FEE_TIERS.map((tier) => (
              <button
                key={tier.label}
                className={`btn small ${feeRate === tier.rate ? "primary" : ""}`}
                style={{ flex: 1 }}
                onClick={() => setFeeRate(tier.rate)}
                title={tier.note}
              >
                {tier.label}
              </button>
            ))}
          </div>
        </div>

        {error && <div className="error">{error}</div>}

        <div className="spacer" />
        <button
          className="btn primary"
          disabled={!recipient.address || !amount || working || checking}
          onClick={() => void review()}
        >
          {checking ? "Checking the name…" : "Review transaction"}
        </button>
      </div>
    </div>
  );
}

function ReviewStep({
  plan,
  paidName,
  scan,
  working,
  error,
  biometricReady,
  onCancel,
  onConfirm,
}: {
  plan: PaymentPlan;
  paidName: string | null;
  scan: ScanResult;
  working: boolean;
  error: string;
  biometricReady: boolean;
  onCancel: () => void;
  onConfirm: (method: ConfirmMethod, passphrase: string) => void;
}) {
  // Read from the signed transaction, not from the form it was built from.
  const { outputs, fee } = describePayment(plan, scan);
  const leaving = outputs.filter((o) => !o.own).reduce((sum, o) => sum + o.value, 0n) + fee;
  // Send-time re-authentication (security report LOW/MED-3).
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

  return (
    <div className="app">
      <div className="topbar">
        {/* Not while confirming: leaving would not stop the payment, which still goes out. */}
        <button className="icon-btn" aria-label="Back" onClick={onCancel} disabled={working}>
          <Icon name="back" />
        </button>
        <h1>Confirm payment</h1>
      </div>

      <div className="content">
        <StepMarker step={3} />
        <div className="card tight">
          {outputs.map((output, i) => (
            <div className="row" style={i === 0 ? { paddingTop: 0 } : undefined} key={i}>
              <div className="grow">
                <div className="title">
                  {i === 0 ? "Sending to" : output.own ? "Change, back to this wallet" : "Also sending to"}
                </div>
                {i === 0 && paidName && <div className="sub">{paidName}</div>}
                <div className="sub whole">{output.address || "a script that is not an address"}</div>
              </div>
              <div className="value money">{formatRxd(output.value, 8)} RXD</div>
            </div>
          ))}
          <div className="row">
            <div className="grow">
              <div className="title">Network fee</div>
              <div className="sub">{plan.inputsUsed} input(s)</div>
            </div>
            <div className="value money">{formatRxd(fee, 8)}</div>
          </div>
          <div className="row">
            <div className="grow">
              <div className="title">Total leaving this wallet</div>
            </div>
            <div className="value money">{formatRxd(leaving, 8)} RXD</div>
          </div>
        </div>

        {outputs[0]?.own && (
          <div className="notice">
            That is one of your own addresses: the payment comes back to this
            wallet, and only the network fee is spent.
          </div>
        )}

        {error && <div className="error">{error}</div>}

        <div className="spacer" />
        {biometricReady && (
          <>
            <button
              className="btn primary"
              disabled={working}
              onClick={() => submit("biometric", "")}
            >
              {working && pending === "biometric"
                ? "Waiting for biometric…"
                : "Confirm with biometrics"}
            </button>
            <div className="hint center">
              An unlocked wallet is not enough on its own — every payment needs
              a biometric or your passphrase. Or use your passphrase below.
            </div>
          </>
        )}

        <div className="field">
          <label>Confirm passphrase</label>
          <input
            type="password"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            placeholder="Re-enter to authorise this payment"
            autoCapitalize="none"
            autoCorrect="off"
            disabled={working}
          />
          <div className="hint">
            Required even though the wallet is unlocked — this is what stops a
            hijacked session from spending on your behalf.
          </div>
        </div>

        <div className="hint">
          Signed on this device with SIGHASH_ALL|FORKID. A broadcast transaction
          cannot be undone.
        </div>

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
      </div>
    </div>
  );
}
