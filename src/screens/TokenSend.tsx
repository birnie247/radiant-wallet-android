import { useEffect, useState } from "react";
import { formatRxd, formatTokenUnits, parseTokenUnits, shortId } from "../lib/money";
import { explorerTxUrl } from "../lib/explorer";
import { openExternalUrl } from "../lib/openUrl";
import { useFilteredTouches } from "../lib/useSecureScreen";
import { useBack } from "../lib/back";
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
import { BroadcastError, FEE_TIERS, MIN_FEE_RATE } from "../lib/wallet";
import {
  estimateTokenSendFee,
  sendFtAmount,
  sendWholeToken,
} from "../lib/glyphs";
import { earlierPaymentSent, forgetUnsettled, markUnsettled } from "../lib/unsettled";
import TokenIcon from "../components/TokenIcon";
import RecipientField, { RECIPIENT_CHANGED, useRecipient } from "../components/RecipientField";
import { Icon } from "../components/Icon";
import Scan from "./Scan";
import type { Nav } from "../types";
import type { TokenBalance } from "../lib/glyphs";

export default function TokenSend({
  nav,
  token,
}: {
  nav: Nav;
  token: TokenBalance;
}) {
  const { session } = nav;
  const network = session.secrets.network;
  const isNft = token.kind === "nft";
  const name = token.metadata?.name ?? token.metadata?.ticker ?? "<Unnamed glyph>";

  // A scanned or pasted link's amount is in RXD, which means nothing for a token.
  const [linkAmountDropped, setLinkAmountDropped] = useState(false);
  const recipient = useRecipient({
    lookupsEnabled: nav.nameLookups,
    onLinkAmount: () => setLinkAmountDropped(true),
  });
  const [amount, setAmount] = useState("");
  const [scanning, setScanning] = useState(false);
  const [feeRate, setFeeRate] = useState<bigint>(MIN_FEE_RATE);
  const [review, setReview] = useState(false);
  /** What the sheet pays: the address as it stood when the sheet opened, and the name it came from. */
  const [payee, setPayee] = useState<{ address: string; name: string | null } | null>(null);
  const [txid, setTxid] = useState("");
  /** The txid shown is an earlier transfer that turned out to have gone out. */
  const [recovered, setRecovered] = useState(false);
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const [linkError, setLinkError] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [pending, setPending] = useState<ConfirmMethod | null>(null);
  const [biometricReady, setBiometricReady] = useState(false);
  /** Review transfer is looking the name up again. */
  const [checking, setChecking] = useState(false);
  // An overlay must not pass taps through to Confirm (Android 9 to 11).
  useFilteredTouches(review);
  // Back closes the sheet, but not while confirming: the transfer would still go out.
  useBack(review, () => {
    if (!working) setReview(false);
    return true;
  });
  // The form behind "Sent" is done with: Back is Close.
  useBack(!!txid, () => {
    nav.openTab("tokens");
    return true;
  });

  // That message is about the text that was in To; it goes when the text changes.
  useEffect(() => {
    setError((e) => (e === RECIPIENT_CHANGED ? "" : e));
  }, [recipient.text]);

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

  useEffect(() => {
    return () => {
      void cancelBiometricPrompt();
    };
  }, []);

  function parseAmountSafe(): bigint | null {
    if (isNft) return token.amount;
    try {
      return parseTokenUnits(amount);
    } catch {
      return null;
    }
  }

  /** Flight-check before the review sheet opens. */
  function preflight(): { amount: bigint; error: string } {
    const parsed = parseAmountSafe();
    if (!parsed || parsed <= 0n) {
      return { amount: 0n, error: isNft ? "" : "Enter a whole number of base units" };
    }
    if (!isNft && parsed > token.amount) {
      return {
        amount: parsed,
        error: `You hold ${formatTokenUnits(token.amount)} of this token`,
      };
    }
    return { amount: parsed, error: "" };
  }

  /** Open the review sheet, once any earlier transfer is known not to be out. */
  async function openReview() {
    const { error: e } = preflight();
    if (e) {
      setError(e);
      return;
    }
    setError("");
    // A transfer whose broadcast failed may have gone out anyway. Sending again
    // after a refresh would send the amount twice, so ask the server first.
    try {
      const earlier = await earlierPaymentSent(session.client, session.secrets);
      if (earlier) {
        setRecovered(true);
        setTxid(earlier);
        void nav.refresh();
        return;
      }
    } catch (err) {
      setError(
        `Could not check whether your last transfer went out: ${(err as Error).message}. Try again before sending another.`,
      );
      return;
    }
    const address = recipient.address;
    const paidName = recipient.payingName;
    if (!address) return;
    if (paidName) setChecking(true);
    const unchanged = await recipient.confirmUnchanged();
    setChecking(false);
    if (!unchanged) {
      setError(RECIPIENT_CHANGED);
      return;
    }
    setPayee({ address, name: paidName });
    setReview(true);
  }

  async function performSend(method: ConfirmMethod, secret: string) {
    const { amount: parsed, error: preflightError } = preflight();
    if (!payee) return;
    if (preflightError) {
      setError(preflightError);
      setReview(false);
      return;
    }
    setError("");
    setWorking(true);
    setPending(method);
    try {
      // Send-time re-authentication, identical to an RXD payment: an unlocked
      // session must not be sufficient to move tokens on its own.
      if (method === "biometric") {
        await confirmWithBiometric(session.secrets);
      } else {
        await confirmWithPassphrase(secret, session.secrets);
      }
    } catch (e) {
      const message = (e as Error).message || "Could not confirm this send";
      setError(isBiometricCancellation(message) ? "" : message);
      setWorking(false);
      return;
    }
    try {
      // Both helpers broadcast internally, so there is no second broadcast
      // step — and no window where a signed toxic transaction sits in memory.
      const sent =
        isNft || parsed === token.amount
          ? await sendWholeToken({
              client: session.client,
              scan: session.scan,
              token,
              to: payee.address,
              feeRate,
              network,
            })
          : await sendFtAmount({
              client: session.client,
              scan: session.scan,
              token,
              to: payee.address,
              amount: parsed,
              feeRate,
              network,
            });
      forgetUnsettled(session.secrets);
      setTxid(sent.txid);
      setReview(false);
      await nav.refresh();
    } catch (e) {
      if (e instanceof BroadcastError) {
        markUnsettled(session.secrets, e.txid);
        setError(
          `${e.message}. It may still have gone out: Review transfer checks before anything is sent again.`,
        );
      } else {
        setError((e as Error).message);
      }
      setReview(false);
    } finally {
      setWorking(false);
    }
  }

  function useMax() {
    if (isNft) return;
    setAmount(token.amount.toString());
  }

  if (txid) {
    return (
      <div className="app">
        <div className="topbar">
          <button className="icon-btn" aria-label="Close" onClick={() => nav.openTab("tokens")}>
            <Icon name="close" />
          </button>
          <h1>Sent</h1>
        </div>
        <div className="content">
          <div className="success-box">
            {recovered
              ? "Your earlier transfer did go out. Nothing new was sent."
              : "Token transaction broadcast."}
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
          <div className="hint">
            The output carrying {name} is now owned by the recipient. Your
            balance updates on the next refresh.
          </div>
          <button className="btn primary" onClick={() => nav.openTab("home")}>
            Done
          </button>
        </div>
      </div>
    );
  }

  const pre = preflight();
  const estFee = estimateTokenSendFee(
    session.scan,
    token,
    isNft ? null : pre.amount || null,
    feeRate,
  );

  return (
    <div className="app">
      <div className="topbar">
        <button className="icon-btn" aria-label="Back" onClick={nav.back}>
          <Icon name="back" />
        </button>
        <h1>Send token</h1>
      </div>

      <div className="content">
        <div className="card tight">
          <div className="row" style={{ paddingTop: 0 }}>
            <TokenIcon token={token} size={36} />
            <div className="grow">
              <div className="title">{name}</div>
              <div className="sub">
                {isNft
                  ? `Whole token · ${formatRxd(token.lockedPhotons, 8)} RXD inside`
                  : `You hold ${formatTokenUnits(token.amount)}`}
              </div>
            </div>
          </div>
        </div>

        {!isNft && (
          <div className="field">
            <label>Amount (base units)</label>
            <input
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0"
              inputMode="numeric"
              autoCorrect="off"
            />
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <div className="hint">Whole base units</div>
              <button className="btn small ghost" onClick={useMax}>
                Max
              </button>
            </div>
          </div>
        )}

        <RecipientField
          control={{
            ...recipient,
            setText: (value) => {
              setLinkAmountDropped(false);
              recipient.setText(value);
            },
          }}
          onScan={() => setScanning(true)}
        />
        {scanning && (
          <Scan
            onResult={(text) => {
              setScanning(false);
              setLinkAmountDropped(false);
              recipient.setText(text);
            }}
            onClose={() => setScanning(false)}
          />
        )}
        {linkAmountDropped && (
          <div className="hint">The amount in that code is in RXD and was not used.</div>
        )}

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
          <div className="hint">
            Paid from your ordinary RXD balance — the token output is never
            spent as a fee, so the token cannot be burned by sending it.
          </div>
        </div>

        {error && !review && <div className="error">{error}</div>}

        <div className="spacer" />
        <button
          className="btn primary"
          disabled={!recipient.address || working || checking || (!isNft && !amount)}
          onClick={() => void openReview()}
        >
          {checking ? "Checking the name…" : "Review transfer"}
        </button>
      </div>

      {review && (
        // No backdrop dismiss while confirming: the transfer would still go out.
        <div
          className="sheet-backdrop"
          onClick={working ? undefined : () => setReview(false)}
        >
          <div
            className="sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="token-review-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div id="token-review-title" style={{ fontWeight: 700, fontSize: "var(--text-lg)" }}>
              Confirm token transfer
            </div>

            <div className="card tight" style={{ background: "var(--bg)" }}>
              <div className="row" style={{ paddingTop: 0 }}>
                <TokenIcon token={token} size={32} />
                <div className="grow">
                  <div className="title">{name}</div>
                  <div className="sub">{shortId(token.refDisplay, 14, 8)}</div>
                </div>
                <div className="value">
                  {isNft ? "1 whole token" : `${formatTokenUnits(pre.amount)} units`}
                </div>
              </div>
              <div className="row">
                <div className="grow">
                  <div className="title">To</div>
                  {payee?.name && <div className="sub">{payee.name}</div>}
                  <div className="sub whole">{payee?.address}</div>
                </div>
              </div>
              {isNft && token.lockedPhotons > 0n && (
                <div className="row">
                  <div className="grow">
                    <div className="title">RXD inside the token</div>
                    <div className="sub whole">Goes to the recipient with it</div>
                  </div>
                  <div className="value money">{formatRxd(token.lockedPhotons, 8)} RXD</div>
                </div>
              )}
              <div className="row">
                <div className="grow">
                  <div className="title">Est. network fee</div>
                  <div className="sub">
                    {estFee === null
                      ? "unavailable — check fee balance"
                      : pre.amount === token.amount
                        ? "whole-balance send"
                        : "partial send"}
                  </div>
                </div>
                <div className={estFee === null ? "value" : "value money"}>
                  {estFee === null ? "—" : `≈ ${formatRxd(estFee, 8)} RXD`}
                </div>
              </div>
            </div>

            {error && <div className="error">{error}</div>}

            {biometricReady && (
              <>
                <button
                  className="btn primary"
                  disabled={working}
                  onClick={() => void performSend("biometric", "")}
                >
                  {working && pending === "biometric"
                    ? "Waiting for biometric…"
                    : "Confirm with biometrics"}
                </button>
                <div className="hint center">Or enter your passphrase below.</div>
              </>
            )}

            <div className="field">
              <label>Confirm passphrase</label>
              <input
                type="password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder="Re-enter to authorise this transfer"
                autoCapitalize="none"
                autoCorrect="off"
                disabled={working}
              />
            </div>

            <div className="hint">
              Signed on this device. A broadcast token transfer cannot be
              undone — the recipient becomes the owner immediately.
            </div>

            <div className="btn-row">
              <button
                className="btn ghost"
                onClick={() => setReview(false)}
                disabled={working}
              >
                Cancel
              </button>
              <button
                className={biometricReady ? "btn" : "btn primary"}
                onClick={() => void performSend("passphrase", passphrase)}
                disabled={working || passphrase.length === 0}
              >
                {working && pending === "passphrase"
                  ? "Sending…"
                  : "Confirm & send"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
