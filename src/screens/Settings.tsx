import { useEffect, useLayoutEffect, useState } from "react";
import {
  allServers,
  canonicalServerUrl,
  hiddenServers,
  setCustomServerVerified,
  type ServerEntry,
} from "../lib/servers";
import { biometricStatus, type BiometricStatus } from "../lib/biometric";
import { useBack } from "../lib/back";
import { Icon, type IconName } from "../components/Icon";
import AboutPage from "./settings/AboutPage";
import DisplayPage from "./settings/DisplayPage";
import NamesPage from "./settings/NamesPage";
import NetworkPage from "./settings/NetworkPage";
import NotificationsPage from "./settings/NotificationsPage";
import SecurityPage from "./settings/SecurityPage";
import WalletPage from "./settings/WalletPage";
import type { Nav, SettingsPage } from "../types";

/** The list, in order. */
const PAGES: { id: SettingsPage; icon: IconName; title: string }[] = [
  { id: "wallet", icon: "wallet", title: "Wallet" },
  { id: "network", icon: "network", title: "Network" },
  { id: "security", icon: "lock", title: "Security" },
  { id: "display", icon: "display", title: "Display" },
  { id: "notifications", icon: "bell", title: "Notifications" },
  { id: "names", icon: "name", title: "Names" },
  { id: "about", icon: "info", title: "About" },
];

/**
 * The list of settings, or one of its pages. What two pages share, or must
 * happen whichever page is open, is kept here.
 */
export default function Settings({
  nav,
  opened,
}: {
  nav: Nav;
  /** A new object each time Settings is opened, with the page to open it at, if not the list. */
  opened: { page?: SettingsPage };
}) {
  const { session } = nav;
  const network = session.secrets.network;
  const pushOn = nav.push === "on" || nav.push === "on-unconfirmed";

  const [page, setPage] = useState<SettingsPage | null>(opened.page ?? null);
  // Pressing Settings in the bar while a page is open.
  useLayoutEffect(() => setPage(opened.page ?? null), [opened]);
  // A page starts at its top. In braces: see App.tsx.
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [page]);
  useBack(page !== null, () => {
    setPage(null);
    return true;
  });

  const [bio, setBio] = useState<BiometricStatus | null>(null);
  /** Why biometric unlock turned itself off, after a coin-type switch. */
  const [bioNote, setBioNote] = useState("");

  /**
   * The server list is user-editable, so it is read from the store rather than
   * from a constant. `hiddenCount` drives the "Restore built-in servers" button:
   * removing a curated endpoint hides it instead of destroying the default.
   */
  const [servers, setServers] = useState<ServerEntry[]>(() => allServers(network));
  const [hiddenCount, setHiddenCount] = useState(() => hiddenServers(network).length);

  function reloadServers() {
    setServers(allServers(network));
    setHiddenCount(hiddenServers(network).length);
  }

  /**
   * Canonical form of the live endpoint. `wss://host:443` and `wss://host` are
   * the same server, so the in-use marker and the "already connected" shortcut
   * must compare canonically or the badge silently disappears after a switch
   * between those two spellings.
   */
  const activeServer = canonicalServerUrl(session.endpoint);

  /**
   * `session.endpoint` is only set after a real `server.version` handshake, so
   * being connected to an unverified endpoint the user added IS the proof that it
   * works. Record the measurement once, so the "unverified" badge cannot linger
   * after a successful switch.
   */
  useEffect(() => {
    const current = allServers(network).find(
      (server) => canonicalServerUrl(server.url) === activeServer,
    );
    if (!current?.custom || current.verified) return;
    setCustomServerVerified(network, current.url, true);
    reloadServers();
  }, [network, activeServer]);

  useEffect(() => {
    let alive = true;
    biometricStatus()
      .then((status) => {
        if (alive) setBio(status);
      })
      .catch(() => {
        /* biometrics are optional */
      });
    return () => {
      alive = false;
    };
  }, []);

  /**
   * Always re-read the native state, even after a failure. If the stored key
   * was invalidated (a new fingerprint, or the screen lock was removed) the
   * plugin clears it, and the toggle has to fall back to "Enable" instead of
   * stranding the user with an unlock that can never succeed.
   */
  async function rereadBiometric() {
    try {
      setBio(await biometricStatus());
    } catch {
      /* keep the last known status on screen */
    }
  }

  /** The switch drops the biometric copy, which held the old settings. */
  async function addressSetSwitched() {
    if (bio?.enrolled) {
      setBioNote(
        "Biometric unlock was turned off because the address set changed. Turn it on again to keep using it.",
      );
    }
    await rereadBiometric();
  }

  if (page === null) {
    const inside: Record<SettingsPage, string> = {
      wallet: "Balance, next address and address set",
      network: `Connected to ${session.endpoint.replace("wss://", "")}`,
      security: "Passphrase, biometric unlock and the danger zone",
      display: "USD value, theme and hiding the balance",
      notifications: `Payment notifications are ${pushOn ? "on" : "off"}`,
      names: `Name lookups are ${nav.nameLookups ? "on" : "off"}`,
      about: `Lumen RXD Wallet ${__APP_VERSION__}`,
    };
    return (
      <div className="app">
        <div className="topbar">
          <h1>Settings</h1>
        </div>

        <div className="content">
          <div>
            {PAGES.map(({ id, icon, title }) => (
              <button
                key={id}
                type="button"
                className="row row-button settings-row"
                data-page={id}
                onClick={() => setPage(id)}
              >
                <span className="settings-icon">
                  <Icon name={icon} size={20} />
                </span>
                <span className="grow">
                  <span className="title">{title}</span>
                  <span className="settings-inside">{inside[id]}</span>
                </span>
                <span className="row-chevron">
                  <Icon name="next" size={20} />
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="app settings-page">
      <div className="topbar">
        <button className="icon-btn" aria-label="Back" onClick={() => setPage(null)}>
          <Icon name="back" />
        </button>
        <h1>{PAGES.find((p) => p.id === page)?.title}</h1>
      </div>

      {page === "wallet" && <WalletPage nav={nav} onSwitched={addressSetSwitched} />}
      {page === "network" && (
        <NetworkPage
          nav={nav}
          servers={servers}
          hiddenCount={hiddenCount}
          reloadServers={reloadServers}
          activeServer={activeServer}
        />
      )}
      {page === "security" && (
        <SecurityPage nav={nav} bio={bio} bioNote={bioNote} rereadBiometric={rereadBiometric} />
      )}
      {page === "display" && <DisplayPage nav={nav} />}
      {page === "notifications" && <NotificationsPage nav={nav} />}
      {page === "names" && <NamesPage nav={nav} />}
      {page === "about" && <AboutPage />}
    </div>
  );
}
