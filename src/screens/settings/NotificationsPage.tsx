import type { Nav } from "../../types";

/** What the notifications hint says first, by state. */
const PUSH_STATE: Record<Exclude<Nav["push"], "unavailable">, string> = {
  off: "Nothing is sent.",
  "off-pending":
    "Off. The server has not been told yet, so a notification can still arrive; the wallet will keep trying.",
  blocked: "Notifications are blocked for Lumen in Android's settings.",
  "no-address": "This phone could not get a push address from Google.",
  on: "rxdexplorer.com keeps this phone's push address with your wallet's addresses in hashed form, and asks Google to notify this phone when a payment arrives.",
  "on-unconfirmed": "On. The server has not confirmed yet; the wallet will try again.",
};

/** Whether payment notifications are on, confirmed by the server or not. */
export const pushIsOn = (push: Nav["push"]) => push === "on" || push === "on-unconfirmed";

/** Settings, Notifications: the switch for payment notifications. */
export default function NotificationsPage({ nav }: { nav: Nav }) {
  const pushOn = pushIsOn(nav.push);
  return (
    <div className="content">
      <div className="stack">
        {nav.push === "unavailable" ? (
          <div className="hint">This build cannot receive push notifications.</div>
        ) : (
          <>
            <button
              className="btn"
              disabled={nav.pushBusy}
              onClick={() => void nav.setPush(!pushOn)}
            >
              {pushOn ? "Turn off payment notifications" : "Turn on payment notifications"}
            </button>
            <div className="hint">
              {PUSH_STATE[nav.push]}{" "}
              {pushOn
                ? 'The notification says only "New activity in your wallet". A missing notification does not mean no payment: open the wallet to be sure.'
                : "Turning this on gets this phone a push address from Google and sends it to rxdexplorer.com with your wallet's addresses in hashed form. That server keeps them until you turn this off, so that it can notify you when a payment arrives."}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
