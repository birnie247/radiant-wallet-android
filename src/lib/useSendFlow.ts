import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { RECIPIENT_CHANGED, type RecipientControl } from "../components/RecipientField";
import type { Nav } from "../types";
import { useBack } from "./back";
import { biometricStatus, cancelBiometricPrompt, isBiometricCancellation } from "./biometric";
import { confirmWithBiometric, confirmWithPassphrase, type ConfirmMethod } from "./reauth";
import { earlierPaymentSent, forgetUnsettled, markUnsettled } from "./unsettled";
import { BroadcastError } from "./wallet";

/**
 * The way through both Send screens: who, how much, review, sent. `R` is what a
 * screen's review shows and pays. The checks before a payment is reviewed, and
 * the proof asked for before one is sent, are here and nowhere else.
 */
export function useSendFlow<R>(
  nav: Nav,
  recipient: RecipientControl,
  words: {
    /** What this screen sends, as in "your last payment". */
    payment: string;
    /** Shown when the owner's proof failed without saying why. */
    unconfirmed: string;
    /** Follows a failed broadcast's own message: it may have gone out, and what to do. */
    maybeSent: string;
  },
) {
  const { session } = nav;
  /** Which step of the form is in front; review lies on it for as long as there is one. */
  const [form, setForm] = useState<"who" | "amount">("who");
  /** Counts taps on Review. Another tap, or leaving step two, ends the one before. */
  const reviews = useRef(0);
  const [reviewing, setReviewing] = useState<R | null>(null);
  const [txid, setTxid] = useState("");
  /** The txid shown is an earlier payment that turned out to have gone out. */
  const [recovered, setRecovered] = useState(false);
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const [biometricReady, setBiometricReady] = useState(false);
  /** Review is looking the name up again. */
  const [checking, setChecking] = useState(false);
  /**
   * Review is asking the server about an earlier payment. The answer is given only
   * once, so until it is here this step cannot be left.
   */
  const [settling, setSettling] = useState(false);
  const step = reviewing ? "review" : form;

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

  useBack(step === "amount" && !txid, () => {
    if (!settling) backToWho();
    return true;
  });

  /** From step two back to step one, with everything typed kept. */
  function backToWho() {
    reviews.current += 1;
    setChecking(false);
    setError("");
    setForm("who");
  }

  /**
   * Open the review of what `prepare` makes for this recipient, once any earlier
   * payment is known not to be out. What `prepare` throws is shown instead.
   */
  async function review(prepare: (to: string, paidName: string | null) => R) {
    const tap = ++reviews.current;
    /** False once this review was given up: from then on it changes nothing on screen. */
    const wanted = () => tap === reviews.current;
    setError("");
    // A payment whose broadcast failed may have gone out anyway. Building another
    // now, from its change, would pay twice, so ask the server first.
    setSettling(true);
    try {
      const earlier = await earlierPaymentSent(session.client, session.secrets);
      if (earlier) {
        setRecovered(true);
        setTxid(earlier);
        void nav.refresh();
        return;
      }
    } catch (e) {
      setError(
        `Could not check whether your last ${words.payment} went out: ${(e as Error).message}. Try again before sending another.`,
      );
      return;
    } finally {
      setSettling(false);
    }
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
      setReviewing(prepare(to, paidName));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  /** Prove the owner is here, then `send`, which broadcasts and gives the txid. */
  async function confirm(method: ConfirmMethod, passphrase: string, send: () => Promise<string>) {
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
      const message = (e as Error).message || words.unconfirmed;
      setError(isBiometricCancellation(message) ? "" : message);
      setWorking(false);
      return;
    }
    try {
      const sent = await send();
      forgetUnsettled(session.secrets);
      setTxid(sent);
      setReviewing(null);
      await nav.refresh();
    } catch (e) {
      if (e instanceof BroadcastError) {
        markUnsettled(session.secrets, e.txid);
        setError(`${e.message}. ${words.maybeSent}`);
      } else {
        setError((e as Error).message);
      }
    } finally {
      setWorking(false);
    }
  }

  return {
    step,
    reviewing,
    txid,
    recovered,
    error,
    setError,
    working,
    checking,
    settling,
    biometricReady,
    toAmount: () => setForm("amount"),
    backToWho,
    review,
    confirm,
    /** Back to the form, with any message kept. */
    closeReview: () => setReviewing(null),
    /** The user's own way out of the review. */
    cancelReview: () => {
      void cancelBiometricPrompt();
      setReviewing(null);
      setError("");
    },
  };
}
