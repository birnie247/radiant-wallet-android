import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { App as AndroidApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { Haptics } from "@capacitor/haptics";
import type { ElectrumClient, HDWallet } from "@radiant-core/sdk";
import { deleteVault, hasVault, unlockVault, updateVaultSettings, type WalletSecrets } from "./lib/vault";
import { closeForGood, connect, crossCheckTip, scanWallet, walletFor } from "./lib/wallet";
import { getPreferredServer, isDefaultOperator } from "./lib/servers";
import { loadHistory, type HistoryEntry } from "./lib/history";
import { arrivals, type Seen } from "./lib/arrivals";
import {
  anchorChain,
  applySpv,
  proofCandidates,
  syncChain,
  verifyTransaction,
  type ChainResult,
  type SpvSnapshot,
} from "./lib/spv";
import { perScripthash, watchWalletAddresses, type WatchHandle } from "./lib/liveUpdates";
import { closeTipPeers } from "./lib/wallet";
import { scanTokens, type TokenBalance } from "./lib/glyphs";
import {
  fetchRxdUsd,
  loadFiatEnabled,
  saveFiatEnabled,
  type PriceResult,
} from "./lib/price";
import {
  applyTheme,
  loadHideBalance,
  loadTheme,
  PHONE_IS_LIGHT,
  saveHideBalance,
  saveTheme,
  type ThemeChoice,
} from "./lib/display";
import { loadNameLookups, saveNameLookups } from "./lib/waveNames";
import {
  addressesToAsk,
  checkIsDue,
  findOwnNames,
  loadShowMyNames,
  nextChange,
  saveShowMyNames,
  shownNames,
  type OwnName,
  type OwnNamesResult,
} from "./lib/ownNames";
import {
  addPendingUnregister,
  clearStorageKeepingPending,
  digestOf,
  dropPendingUnregister,
  hashesToRegister,
  loadPendingUnregisters,
  loadPushAsked,
  loadPushEnabled,
  loadPushState,
  registerPush,
  registrationDue,
  savePushAsked,
  savePushEnabled,
  savePushState,
  unregisterPush,
  type PushTry,
} from "./lib/push";
import {
  askForNotifications,
  ensureChannel,
  getPushAddress,
  giveUpPushAddress,
  notificationsAllowed,
  pushConfigured,
} from "./lib/pushPlugin";
import { paymentRecordStore } from "./lib/paymentRecordStore";
import { disableBiometricUnlock, unlockWithBiometric } from "./lib/biometric";
import { loadAutoLockMs, saveAutoLockMs } from "./lib/autoLock";
import { useAutoLock } from "./lib/useAutoLock";
import { useSheetFocus } from "./lib/useSheetFocus";
import { handleBack, useBack } from "./lib/back";
import { barVisible, openTab, pop, push as pushScreen, type Tab } from "./lib/navStack";
import { parseRecipient } from "./lib/recipient";
import { scannerAvailable } from "./lib/scanner";
import {
  acquireSecureScreen,
  releaseSecureScreen,
} from "./lib/screenSecurity";
import type { Nav, Screen, Session, SettingsPage } from "./types";
import BrandMark from "./components/BrandMark";
import TabBar from "./components/TabBar";
import Activity from "./screens/Activity";
import Onboarding from "./screens/Onboarding";
import Unlock from "./screens/Unlock";
import Home from "./screens/Home";
import Receive from "./screens/Receive";
import Scan from "./screens/Scan";
import Send from "./screens/Send";
import Settings from "./screens/Settings";
import Tokens from "./screens/Tokens";
import TokenDetail from "./screens/TokenDetail";
import TokenSend from "./screens/TokenSend";

/** L1: screenshots are blocked app-wide unless the user opts out. */
const ALLOW_SCREENSHOTS_KEY = "rxd.security.allowScreenshots";

/** Payment notifications as stored, in a build that can receive them. */
function storedPush(): Nav["push"] {
  if (loadPushEnabled()) return loadPushState() ? "on" : "on-unconfirmed";
  return loadPendingUnregisters().length > 0 ? "off-pending" : "off";
}

/** One short vibration. A phone that cannot is no reason to say anything. */
async function vibrateOnce(): Promise<void> {
  try {
    await Haptics.vibrate({ duration: 40 });
  } catch {
    /* ignore */
  }
}

export default function App() {
  const [booted, setBooted] = useState(false);
  const [hasExisting, setHasExisting] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  /** The screens open, Home first and the one on screen last. */
  const [stack, setStack] = useState<Screen[]>(() => openTab("home"));
  const stackRef = useRef(stack);
  const screen = stack[stack.length - 1];
  /** A scanned recipient for Send, or a token's Send, to open with; any navigation or lock drops it. */
  const [sendText, setSendText] = useState<string | undefined>();
  /** The page of Settings open, or null for its list. Going to Settings starts it over; Back does not. */
  const [settingsPage, setSettingsPage] = useState<SettingsPage | null>(null);
  /** The scanner opened from the bar. */
  const [scanning, setScanning] = useState(false);
  const [canScan, setCanScan] = useState(false);
  const [busy, setBusy] = useState("");
  /** Why the last refresh failed; the scan on screen is the last good one. */
  const [refreshError, setRefreshError] = useState("");
  /** Why setup could not open the wallet it just saved, shown on Unlock. */
  const [startError, setStartError] = useState("");
  const [history, setHistory] = useState<HistoryEntry[] | null>(null);
  /** The rows on screen, for a reload to fall back on. */
  const historyRef = useRef(history);
  historyRef.current = history;
  /** The payments seen since the unlock or the last switch; null until a history has loaded whole. */
  const seenRef = useRef<Seen | null>(null);
  /** Goes up by one when a payment lands while the wallet is on screen. */
  const [pulse, setPulse] = useState(0);
  const [historyTotal, setHistoryTotal] = useState(0);
  /** The last history load was whole: with no rows, the wallet has none. */
  const [historyKnown, setHistoryKnown] = useState(false);
  const [tipDrift, setTipDrift] = useState<number | null>(null);
  /**
   * The last reload could neither read the history nor compare the servers, so
   * what stands from before is no longer being checked.
   */
  const [reloadMissed, setReloadMissed] = useState(false);
  /**
   * Result of verifying the header chain (see src/lib/spv.ts). Null until the first
   * attempt finishes; `ok` false carries the reason.
   */
  const [spv, setSpv] = useState<ChainResult | null>(null);
  /**
   * How many displayed transactions SPV checked and how many proved. Kept separate
   * from `spv` because "the chain verified" and "your transactions are proven" are
   * different claims, and the count must not imply more than was checked.
   */
  const [spvProofs, setSpvProofs] = useState<{ checked: number; proven: number } | null>(null);
  const [allowScreenshots, setAllowScreenshotsState] = useState<boolean>(() => {
    try {
      return localStorage.getItem(ALLOW_SCREENSHOTS_KEY) === "1";
    } catch {
      return false;
    }
  });

  /** Glyph token balances (identity = ref), refreshed in the background. */
  const [tokens, setTokens] = useState<TokenBalance[]>([]);
  const [tokensScanning, setTokensScanning] = useState(false);
  const [tokensError, setTokensError] = useState(false);
  /** RXD photons locked inside token UTXOs — reported separately from RXD. */
  const [lockedPhotons, setLockedPhotons] = useState<bigint>(0n);
  /** Token opened on the detail/send screens, kept in sync across re-scans. */
  const [selectedToken, setSelectedToken] = useState<TokenBalance | null>(null);
  /** Drops results from superseded token scans (slow older run must lose). */
  const tokenEpochRef = useRef(0);
  /** The same for history loads. */
  const historyEpochRef = useRef(0);
  /** The same for push subscriptions: only the newest watch is kept. */
  const watchEpochRef = useRef(0);

  /** How long the app may sit in the background before it locks itself. */
  const [autoLockMs, setAutoLockMsState] = useState<number>(loadAutoLockMs);

  /** RXD/USD price for display. Null when unavailable or fiat is switched off. */
  const [price, setPrice] = useState<PriceResult | null>(null);
  const [fiatEnabled, setFiatEnabledState] = useState<boolean>(loadFiatEnabled);

  /** Every change of screen goes through here. */
  const show = useCallback((next: Screen[], text?: string) => {
    stackRef.current = next;
    setStack(next);
    setSendText(text);
  }, []);

  const back = useCallback(() => {
    const next = pop(stackRef.current);
    if (next) show(next);
    else void AndroidApp.minimizeApp().catch(() => undefined);
  }, [show]);

  // Android's Back button: what lies over the screen first, then the screen itself.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const listener = AndroidApp.addListener("backButton", () => {
      if (!handleBack()) back();
    });
    // A failure leaves Back to Android; it must not look like a failed start.
    listener.catch(() => undefined);
    return () => void listener.then((l) => l.remove()).catch(() => undefined);
  }, [back]);

  // The screens share one page: a new one starts at its top. In braces: newer
  // WebViews return a promise from scrollTo, which React would call as a clean-up.
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [screen]);

  const setFiatEnabled = useCallback((enabled: boolean) => {
    setFiatEnabledState(enabled);
    saveFiatEnabled(enabled);
    // Switching it off must also stop the requests immediately.
    if (!enabled) setPrice(null);
    else void fetchRxdUsd().then(setPrice).catch(() => undefined);
  }, []);

  const hydratePrice = useCallback(async () => {
    if (!fiatEnabled) {
      setPrice(null);
      return;
    }
    // Never throws: a price API being down must not affect the wallet.
    setPrice(await fetchRxdUsd());
  }, [fiatEnabled]);

  const [theme, setThemeState] = useState<ThemeChoice>(loadTheme);

  const setTheme = useCallback((choice: ThemeChoice) => {
    setThemeState(choice);
    saveTheme(choice);
  }, []);

  // Again when the phone's own setting changes: System follows it, and Android's
  // bars must not, under another choice.
  useLayoutEffect(() => {
    const apply = () => applyTheme(theme);
    apply();
    const phone = window.matchMedia(PHONE_IS_LIGHT);
    phone.addEventListener("change", apply);
    return () => phone.removeEventListener("change", apply);
  }, [theme]);

  const [hideBalance, setHideBalanceState] = useState<boolean>(loadHideBalance);

  const setHideBalance = useCallback((hidden: boolean) => {
    setHideBalanceState(hidden);
    saveHideBalance(hidden);
  }, []);

  const [nameLookups, setNameLookupsState] = useState<boolean>(loadNameLookups);

  const setNameLookups = useCallback((enabled: boolean) => {
    setNameLookupsState(enabled);
    saveNameLookups(enabled);
  }, []);

  /** The user's choice in Settings; null until they make one. */
  const [showMyNamesChoice, setShowMyNamesState] = useState<boolean | null>(loadShowMyNames);

  const setShowMyNames = useCallback((enabled: boolean) => {
    setShowMyNamesState(enabled);
    saveShowMyNames(enabled);
  }, []);

  const [push, setPushShown] = useState<Nav["push"]>("unavailable");
  const [pushBusy, setPushBusy] = useState(false);

  const setAutoLockMs = useCallback((ms: number) => {
    setAutoLockMsState(ms);
    saveAutoLockMs(ms);
  }, []);

  const setAllowScreenshots = useCallback((allow: boolean) => {
    setAllowScreenshotsState(allow);
    try {
      localStorage.setItem(ALLOW_SCREENSHOTS_KEY, allow ? "1" : "0");
    } catch {
      /* ignore storage failure */
    }
  }, []);

  const sessionRef = useRef<Session | null>(null);
  sessionRef.current = session;

  /**
   * Bumped by lock() and by a coin-type or server switch. Async work that
   * started under an older value must not write its session back: a re-scan
   * that finished after lock() used to reopen the wallet, and an older scan
   * could undo a switch.
   */
  const sessionGenRef = useRef(0);

  useEffect(() => {
    setHasExisting(hasVault());
    setBooted(true);
  }, []);

  /** When the chain was last verified, so the 60 s poll does not redo it. */
  const lastSpvAtRef = useRef(0);
  /**
   * What the last passing chain check established, applied to every history
   * reload: proofs run every five minutes, reloads every minute.
   */
  const spvSnapshotRef = useRef<SpvSnapshot | null>(null);

  /**
   * Forget the chain check, the history and the comparison of servers. They
   * belong to one session on one server, so a lock or a switch must not carry
   * them to the next one. A reload only replaces each once it has a new result,
   * so that Home shows no gap every minute.
   */
  const resetChecks = useCallback(() => {
    lastSpvAtRef.current = 0;
    spvSnapshotRef.current = null;
    setSpv(null);
    setSpvProofs(null);
    setTipDrift(null);
    setReloadMissed(false);
    historyRef.current = null; // now: a switch loads the next history before it renders
    seenRef.current = null;
    setHistory(null);
    setHistoryTotal(0);
    setHistoryKnown(false);
  }, []);

  /**
   * SPV: verify the header chain from the pinned checkpoint, then prove that each
   * confirmed transaction we are displaying really sits in one of those blocks.
   *
   * Background work, never blocking spending. A failed proof is recorded rather than
   * thrown: the wallet stays usable, but the row stops claiming to be verified,
   * which is the honest outcome if a server is lying.
   */
  const verifySpv = useCallback(
    async (next: Session, entries: HistoryEntry[], independentTip: number | null) => {
      // The backstop poll reloads history every minute; re-proving the same headers
      // that often is wasted work.
      if (Date.now() - lastSpvAtRef.current < 5 * 60_000) return;
      // A result for a session that has since been locked or switched is dropped.
      const gen = sessionGenRef.current;

      let chain: ChainResult;
      try {
        chain = anchorChain(await syncChain(next.client), independentTip);
      } catch (e) {
        chain = {
          ok: false,
          tip: 0,
          tipHash: "",
          checked: 0,
          reason: (e as Error).message || "header verification failed",
          merkleRoots: new Map(),
        };
      }
      if (gen !== sessionGenRef.current) return;
      if (!chain.ok) {
        spvSnapshotRef.current = null;
        setSpv(chain);
        setSpvProofs(null);
        setHistory((current) => current && applySpv(current, null));
        return;
      }
      lastSpvAtRef.current = Date.now();

      // Each proof costs a round trip, so bound the work.
      const confirmed = proofCandidates(entries);
      const proofs = await Promise.all(
        confirmed.map(async (entry) => {
          try {
            const proof = await verifyTransaction(
              next.client,
              entry.txid,
              entry.height,
              chain.merkleRoots,
            );
            return [entry.txid, proof] as const;
          } catch {
            return [
              entry.txid,
              { verified: false, reason: "proof request failed", height: entry.height },
            ] as const;
          }
        }),
      );
      if (gen !== sessionGenRef.current) return;
      spvSnapshotRef.current = { tip: chain.tip, proofs: new Map(proofs) };
      // Record what was actually checked: `checked` is the number of proofs
      // attempted, not the number of confirmed rows, so the UI cannot overstate.
      // Together with the chain: until then the last result stays on screen.
      setSpv(chain);
      setSpvProofs({
        checked: proofs.length,
        proven: proofs.filter(([, proof]) => proof.verified).length,
      });
      setHistory((current) => current && applySpv(current, spvSnapshotRef.current));
    },
    [lastSpvAtRef],
  );

  /**
   * Load confirmation-annotated history in the background, then verify it.
   * Deliberately non-blocking: the wallet is usable before this resolves, and a
   * server that refuses to serve history must not stop the user spending.
   */
  const hydrateHistory = useCallback(async (next: Session) => {
    const gen = sessionGenRef.current;
    // Pushes and polls overlap: an older load finishing last must not win.
    const epoch = ++historyEpochRef.current;
    const current = () => gen === sessionGenRef.current && epoch === historyEpochRef.current;
    try {
      const result = await loadHistory(next.client, next.scan.addresses, {
        limit: 25,
        last: historyRef.current,
      });
      // History from a session that was locked or switched meanwhile is dropped.
      if (!current()) return;
      // Proofs and confirmations from the last passing chain check carry over.
      setHistory(applySpv(result.entries, spvSnapshotRef.current));
      if (result.totalKnown !== null) setHistoryTotal(result.totalKnown);

      // Only from a whole load: rows kept from the last one say nothing new.
      setHistoryKnown(result.complete);
      if (result.complete) {
        const { seen, arrived } = arrivals(seenRef.current, result.entries);
        seenRef.current = seen;
        const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (arrived && document.visibilityState === "visible" && !still) {
          setPulse((count) => count + 1);
          void vibrateOnce();
        }
      }

      // MEDIUM-2: confirm the primary server's tip against an independent
      // operator. Best effort — a wallet must stay usable if it fails.
      const other = await crossCheckTip(next.secrets.network, next.endpoint);
      if (!current()) return;
      // Only from a tip the server gave: an unknown one is not 0. With no
      // comparison the last one stands: silence is not agreement.
      const compared = other !== null && result.tipHeight !== null;
      if (compared) setTipDrift(Math.abs(result.tipHeight! - other.height));
      setReloadMissed(!result.complete && !compared);

      // SPV, with the entries just loaded (passing them in avoids racing state).
      await verifySpv(next, result.entries, other?.height ?? null);
    } catch {
      if (!current()) return;
      // The rows of the last load that worked stay.
      setHistory((shown) => shown ?? []);
      setHistoryKnown(false);
      setReloadMissed(true);
    }
  }, [verifySpv]);

  /**
   * Read the Glyph token indexes for the scanned addresses.
   *
   * Strictly background work: a failing token index must never affect
   * balances or spending, so errors keep the previous list and only set the
   * stale flag. An epoch counter discards results from superseded runs, since
   * the 60s poll plus burst pushes can stack several scans.
   */
  const hydrateTokens = useCallback(async (next: Session) => {
    const epoch = ++tokenEpochRef.current;
    setTokensScanning(true);
    try {
      const result = await scanTokens(next.client, next.scan.addresses);
      if (epoch !== tokenEpochRef.current) return;
      setTokens(result.tokens);
      setTokensError(false);
      setLockedPhotons(result.lockedPhotons);
      // Keep any open detail/send screen pointing at the fresh balance of the
      // same artifact. A token that left the wallet stays selected, emptied:
      // dropping it closed the send screen that showed its transaction id.
      setSelectedToken((cur) =>
        cur
          ? (result.tokens.find((t) => t.ref === cur.ref) ?? {
              ...cur,
              amount: 0n,
              lockedPhotons: 0n,
              utxos: [],
            })
          : null,
      );
    } catch {
      if (epoch !== tokenEpochRef.current) return;
      setTokensError(true);
    } finally {
      if (epoch === tokenEpochRef.current) setTokensScanning(false);
    }
  }, []);

  const openToken = useCallback((token: TokenBalance) => {
    setSelectedToken(token);
    show(pushScreen(stackRef.current, "tokenDetail"));
  }, [show]);

  const openTokenSend = useCallback((token: TokenBalance) => {
    setSelectedToken(token);
    show(pushScreen(stackRef.current, "tokenSend"));
  }, [show]);

  /** One scan at a time; push notifications arrive in bursts. */
  const scanningRef = useRef(false);
  /** Active push subscriptions for this unlocked session. */
  const watchRef = useRef<WatchHandle | null>(null);
  /** Indirection so the watcher can trigger the newest runScan without a cycle. */
  const onPushRef = useRef<() => void>(() => {});

  /**
   * Replace the push subscriptions for the current address set.
   *
   * Push is an optimisation, not the only way balances update: if the server
   * refuses a subscription (some cap them) the backstop poll still runs.
   */
  const establishWatch = useCallback(async (next: Session) => {
    // Two calls can overlap; each used to install a watch, and the first one's
    // subscriptions were never disposed.
    const epoch = ++watchEpochRef.current;
    const old = watchRef.current;
    watchRef.current = null;
    try {
      await old?.dispose();
    } catch {
      /* ignore */
    }
    let watch: WatchHandle | null = null;
    try {
      watch = await watchWalletAddresses(
        perScripthash(next.client),
        next.scan.addresses,
        () => onPushRef.current(),
        // Also subscribe to the zeroed-ref token scripthashes so incoming
        // Glyphs trigger the same live re-scan as ordinary payments.
        { includeTokens: true },
      );
    } catch {
      /* ignore — the poll covers it */
    }
    if (epoch !== watchEpochRef.current) {
      // A newer call (or a lock) took over meanwhile.
      try {
        await watch?.dispose();
      } catch {
        /* ignore */
      }
      return;
    }
    watchRef.current = watch;
  }, []);

  /** Connect, scan, and hold the wallet in memory. */
  const openWallet = useCallback(async (secrets: WalletSecrets) => {
    setBusy("Connecting to a Radiant server…");
    /** This start's connection, until the session holds it. */
    let unclaimed: ElectrumClient | null = null;
    try {
      const { client, endpoint } = await connect(
        secrets.network,
        secrets.server || getPreferredServer() || undefined,
        (url) => setBusy(`Connecting to ${url.replace("wss://", "")}…`),
      );
      unclaimed = client;

      // Coin type, BIP39 passphrase and account as stored with the wallet. A
      // wallet restored on the older address set stores coin type 0, which is
      // the only way the same phrase reaches those addresses.
      const wallet = walletFor(secrets);

      setBusy("Scanning the blockchain…");
      const scan = await scanWallet(client, wallet, {
        onProgress: setBusy,
      });

      const next: Session = {
        secrets,
        wallet,
        client,
        endpoint,
        scan,
        // Token fields start empty; hydrateTokens fills them in the background.
        tokens: [],
        tokensScanning: false,
        tokensError: false,
        lockedPhotons: 0n,
      };
      setSession(next);
      unclaimed = null;
      show(openTab("home"));
      void hydrateHistory(next);
      void hydratePrice();
      void hydrateTokens(next);
      // Subscribe to pushes so the balance keeps itself current.
      void establishWatch(next);
    } finally {
      // A start that failed must not leave its connection open, reconnecting.
      if (unclaimed) closeForGood(unclaimed);
      setBusy("");
    }
  }, [hydrateHistory, hydratePrice, establishWatch, hydrateTokens, show]);

  /**
   * Re-scan balances against the live connection.
   *
   * `silent` runs it in the background: no "Refreshing…" overlay, no busy text.
   * That path is used by server push notifications and the backstop poll, so an
   * incoming payment never interrupts whatever the user is doing.
   */
  const runScan = useCallback(
    async (silent: boolean) => {
      const current = sessionRef.current;
      // One scan at a time: pushes can arrive in bursts, and overlapping scans
      // would fight over the session.
      if (!current || scanningRef.current) return;
      const gen = sessionGenRef.current;
      scanningRef.current = true;
      if (!silent) setBusy("Refreshing…");
      try {
        const scan = await scanWallet(current.client, current.wallet, {
          onProgress: silent ? undefined : setBusy,
        });
        // Locked or switched meanwhile: `current` must not come back.
        if (gen !== sessionGenRef.current) return;
        const next = { ...current, scan };
        setSession(next);
        setRefreshError("");
        void hydrateHistory(next);
        void hydratePrice();
        void hydrateTokens(next);
        // The set of addresses with activity can grow, so re-subscribe.
        void establishWatch(next);
      } catch (e) {
        // A failed scan keeps the last good one on screen and says why, rather
        // than show an empty wallet.
        if (gen === sessionGenRef.current) {
          setRefreshError((e as Error).message || "the server did not answer");
        }
      } finally {
        scanningRef.current = false;
        if (!silent) setBusy("");
      }
    },
    [hydrateHistory, hydratePrice, establishWatch, hydrateTokens],
  );

  /** User-initiated refresh (Home screen button, after a send). */
  const refresh = useCallback(() => runScan(false), [runScan]);

  /**
   * Re-derive the same phrase under a different SLIP-44 coin type.
   *
   * Order matters and is deliberate: the passphrase is verified, then the new
   * address set is scanned, and only then is the vault re-encrypted. A wrong
   * passphrase or an unreachable server therefore leaves both the stored vault
   * and the wallet on screen exactly as they were — no state can disagree with
   * what is persisted.
   */
  const switchDerivation = useCallback(
    async (coinType: number, passphrase: string) => {
      const current = sessionRef.current;
      if (!current) return;
      const gen = sessionGenRef.current;
      setBusy("Checking passphrase…");
      try {
        // Throws on a wrong passphrase, before anything is derived or written.
        const candidate = await unlockVault(passphrase);
        const wallet = walletFor(candidate, coinType);
        setBusy("Scanning the blockchain…");
        const scan = await scanWallet(current.client, wallet, {
          onProgress: setBusy,
        });
        // Locked meanwhile: change nothing.
        if (gen !== sessionGenRef.current) return;
        // Persist last: from here on the wallet on screen matches the vault.
        const secrets = await updateVaultSettings(passphrase, { coinType });
        // The biometric copy holds the old settings and would reopen the old
        // address set, so it goes; Settings offers to turn it on again.
        await disableBiometricUnlock();
        // Locked while saving: the vault has the new coin type, and the next
        // unlock uses it.
        if (gen !== sessionGenRef.current) return;
        sessionGenRef.current++; // an older scan must not undo the switch
        resetChecks();
        setRefreshError("");
        const next: Session = { ...current, secrets, wallet, scan };
        setSession(next);
        void hydrateHistory(next);
        void hydrateTokens(next);
        // The watched address set is entirely new.
        void establishWatch(next);
      } finally {
        setBusy("");
      }
    },
    [hydrateHistory, establishWatch, hydrateTokens, resetChecks],
  );

  // A push notification means "something changed": scan quietly, no overlay.
  useEffect(() => {
    onPushRef.current = () => void runScan(true);
  }, [runScan]);

  // Backstop poll. Pushes normally arrive within a second, but a server that
  // does not push — or a socket that died silently — would otherwise leave the
  // balance stale until the user tapped Refresh. Deliberately gentle (60s) and
  // only while the app is actually on screen.
  const hasSession = session !== null;
  useEffect(() => {
    if (!hasSession) return;
    const POLL_MS = 60_000;
    const id = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void runScan(true);
    }, POLL_MS);
    return () => window.clearInterval(id);
  }, [hasSession, runScan]);

  // Is there a scanner? Asked once an unlock; without one the bar has no Scan.
  useEffect(() => {
    if (!hasSession) return;
    let alive = true;
    void scannerAvailable().then((available) => alive && setCanScan(available));
    return () => {
      alive = false;
    };
  }, [hasSession]);

  /** The wallet's own names, as last confirmed. In memory only. */
  const [foundNames, setFoundNames] = useState<{ wallet: HDWallet; names: OwnName[]; at: number } | null>(null);
  /** The names check of one wallet: the one running, and how the last one ended. */
  const namesCheckRef = useRef<{
    wallet: HDWallet;
    running?: AbortController;
    last?: { asked: string; at: number; ok: boolean };
  } | null>(null);
  // With no choice made, on only with the default operator's server, which sees
  // this wallet's addresses already.
  const showMyNames =
    showMyNamesChoice ?? (session !== null && isDefaultOperator(session.secrets.network, session.endpoint));
  const namesOn = nameLookups && showMyNames;
  const lastScan = session?.scan;

  // After each scan, ask which names the wallet holds. No cleanup: a newer scan
  // leaves a running check alone. A lock, another wallet or a switch off drops it.
  useEffect(() => {
    const wallet = namesOn ? sessionRef.current?.wallet : undefined;
    const before = namesCheckRef.current;
    if (before && before.wallet !== wallet) {
      before.running?.abort();
      namesCheckRef.current = null;
      setFoundNames(null);
    }
    if (!wallet || !lastScan) return;
    // A push can scan while the app is hidden: the next scan on screen asks.
    if (document.visibilityState !== "visible") return;
    const check = (namesCheckRef.current ??= { wallet });
    if (check.running) return;
    const asked = addressesToAsk(lastScan);
    const key = asked.join();
    if (!checkIsDue(check.last, key, Date.now())) return;
    const controller = (check.running = new AbortController());
    const own = new Set([...lastScan.addresses.map((a) => a.key.address), lastScan.nextReceive.address]);
    void findOwnNames(asked, own, { signal: controller.signal })
      // No error is shown for this: a failure is only tried again later.
      .catch((): OwnNamesResult => ({ status: "unavailable" }))
      .then((result) => {
        if (controller.signal.aborted) return;
        check.running = undefined;
        const at = Date.now();
        check.last = { asked: key, at, ok: result.status === "ok" };
        if (result.status === "ok") setFoundNames({ wallet, names: result.names, at });
      });
  }, [lastScan, namesOn]);

  // Draw again when a shown name expires or the names become too old to show.
  const [namesTick, setNamesTick] = useState(0);
  useEffect(() => {
    const now = Date.now();
    const next = foundNames && nextChange(foundNames, now);
    if (next === null) return;
    // A little late on purpose: a timer that fires a moment early would draw the old state.
    const timer = window.setTimeout(() => setNamesTick((tick) => tick + 1), next - now + 50);
    return () => window.clearTimeout(timer);
  }, [foundNames, namesTick]);

  // Payment notifications. Whatever talks to Google or the server for them runs
  // one at a time in pushQueueRef, so a request never overtakes an older one. Only
  // deleting the wallet does not wait its turn, as Android's prompt can hold the
  // queue: it stops the others and waits for an open registration itself.
  const pushQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  /** The switch is being turned off, or the wallet deleted: nothing may register any more. */
  const pushStopRef = useRef(false);
  /**
   * The session (by sessionGenRef) of the newest automatic run, waiting or
   * running. One a session is enough, but it does nothing for another session.
   */
  const pushAutoRef = useRef<number | null>(null);
  /** Since this unlock the phone was asked for its settings and its push address. */
  const pushCheckedRef = useRef(false);
  /** The push address Google last gave. In memory only, like the next two. */
  const pushTokenRef = useRef<string | null>(null);
  /** The last registration tried. */
  const pushTryRef = useRef<PushTry | null>(null);
  /** The registration waiting for its answer. */
  const pushRequestRef = useRef<Promise<unknown> | null>(null);

  const queuePush = useCallback(<T,>(work: () => Promise<T>): Promise<T> => {
    // Not `.then(work)`: that would hand the last job's result to this one.
    const result = pushQueueRef.current.then(() => work());
    pushQueueRef.current = result.catch(() => undefined);
    return result;
  }, []);

  /**
   * If the switch is on, store it as off, with the push address to unregister.
   * Before any request, so that closing the app now loses nothing. True when no
   * address is known: after a restart only Google has the one never confirmed.
   */
  const markPushOff = useCallback((): boolean => {
    if (!loadPushEnabled()) return false;
    const tried = pushTryRef.current;
    const accepted = loadPushState()?.token;
    // The one last sent, as Google drops the one before it, unless the server refused it.
    const token = (tried?.refused ? accepted : tried?.token) ?? accepted ?? tried?.token ?? pushTokenRef.current;
    if (token !== null) addPendingUnregister(token);
    savePushAsked(true);
    savePushEnabled(false);
    savePushState(null);
    pushTryRef.current = null;
    pushTokenRef.current = null;
    return token === null;
  }, []);

  /** Tell the server what it is still to forget; what it does not answer stays for the next time. */
  const sendPendingUnregisters = useCallback(async () => {
    await Promise.all(
      loadPendingUnregisters().map(async (token) => {
        if (await unregisterPush(token)) dropPendingUnregister(token);
      }),
    );
  }, []);

  /**
   * With the switch off: tell the server and give the push address up, whichever
   * is still to be done. `askGoogle` is markPushOff's answer.
   */
  const finishPushOff = useCallback(async (askGoogle = false) => {
    const address = askGoogle ? await getPushAddress() : null;
    if (address) addPendingUnregister(address);
    if (loadPendingUnregisters().length === 0 && !loadPushAsked()) return;
    await sendPendingUnregisters();
    if (await giveUpPushAddress()) savePushAsked(false);
    setPushShown((shown) => (shown === "off-pending" ? storedPush() : shown));
  }, [sendPendingUnregisters]);

  /** Register the scan on screen, if the wallet is unlocked. `pressed` skips the waits. */
  const registerScan = useCallback(async (token: string, pressed: boolean) => {
    const scan = sessionRef.current?.scan;
    if (!scan) return;
    const gen = sessionGenRef.current;
    const hashes = hashesToRegister(scan.addresses);
    const digest = await digestOf(hashes);
    // Locked, switched or stopped meanwhile.
    if (gen !== sessionGenRef.current || pushStopRef.current) return;
    const at = Date.now();
    if (!pressed && !registrationDue(loadPushState(), pushTryRef.current, token, digest, at)) return;
    pushTryRef.current = { token, digest, at, refused: false };
    // This registration replaces that one. Any other push address still has to go.
    dropPendingUnregister(token);
    const request = registerPush(token, hashes);
    pushRequestRef.current = request;
    const result = await request;
    pushRequestRef.current = null;
    // Turned off meanwhile: the unregister that follows covers this registration.
    if (pushStopRef.current) return;
    pushTryRef.current = { token, digest, at, refused: result === "refused" };
    if (result === "ok") savePushState({ token, digest, at });
  }, []);

  /** Turn payment notifications on. Returns what Settings then shows. */
  const turnPushOn = useCallback(async (): Promise<Nav["push"]> => {
    await ensureChannel();
    // Null: the phone could not be asked, which says nothing about its settings.
    const allowed = await askForNotifications().catch(() => null);
    if (allowed === null || pushStopRef.current) return storedPush();
    if (!allowed) return "blocked";
    savePushAsked(true); // closed during the wait, the next start gives the address up
    const token = await getPushAddress();
    if (pushStopRef.current) return storedPush();
    if (!token) {
      // Asking has switched Firebase's automatic start on; this switches it off.
      if (await giveUpPushAddress()) savePushAsked(false);
      return "no-address";
    }
    // Stored before the request: the server may keep what it never answers.
    savePushEnabled(true);
    savePushAsked(false);
    savePushState(null);
    pushTokenRef.current = token;
    setPushShown("on-unconfirmed");
    await registerScan(token, true);
    return storedPush();
  }, [registerScan]);

  const setPush = useCallback(
    async (on: boolean) => {
      setPushBusy(true);
      // At once: an automatic registration may still be ahead in the queue.
      if (!on) pushStopRef.current = true;
      const askGoogle = !on && markPushOff();
      try {
        setPushShown(await queuePush(() => (on ? turnPushOn() : finishPushOff(askGoogle).then(storedPush))));
      } finally {
        if (!on) pushStopRef.current = false;
        setPushBusy(false);
      }
    },
    [finishPushOff, markPushOff, queuePush, turnPushOn],
  );

  /** After a scan: whatever is due, without a button press. */
  const keepPush = useCallback(
    async (gen: number) => {
      /** Neither locked nor switched since the scan, nor turned off. */
      const current = () => gen === sessionGenRef.current && sessionRef.current !== null && !pushStopRef.current;
      if (!current()) return;
      if (!loadPushEnabled()) {
        pushCheckedRef.current = true; // turning it on asks the phone itself
        return finishPushOff();
      }
      await sendPendingUnregisters(); // from before it was turned on again
      if (!current() || !(await pushConfigured()) || !current()) return;
      if (!pushCheckedRef.current) {
        // Null: could not ask, which is not "blocked".
        const allowed = await notificationsAllowed().catch(() => null);
        if (!current()) return;
        if (allowed === false) {
          setPushShown("blocked");
          return finishPushOff(markPushOff());
        }
        // Google can change the address while the app is closed. A null changes
        // nothing: giving up here would delete an address that works.
        const token = await getPushAddress();
        if (!current()) return;
        if (token) pushTokenRef.current = token;
        pushCheckedRef.current = true;
      }
      const token = pushTokenRef.current ?? loadPushState()?.token;
      if (!token) return;
      await registerScan(token, false);
      if (!pushStopRef.current) setPushShown(storedPush());
    },
    [finishPushOff, markPushOff, registerScan, sendPendingUnregisters],
  );

  // At app start, locked or not: what Settings shows, and what an earlier run
  // left to do: with the switch on, only an unregister of an older push address.
  useEffect(() => {
    void pushConfigured().then((configured) => {
      if (configured) setPushShown(storedPush());
      void queuePush(() => (loadPushEnabled() ? sendPendingUnregisters() : finishPushOff()));
    });
  }, [finishPushOff, queuePush, sendPendingUnregisters]);

  // After each scan; nothing waits for it, and a failure is only tried again later.
  useEffect(() => {
    const gen = sessionGenRef.current;
    if (!lastScan || pushAutoRef.current === gen) return;
    pushAutoRef.current = gen;
    void queuePush(() => keepPush(gen))
      .catch(() => undefined)
      .finally(() => {
        if (pushAutoRef.current === gen) pushAutoRef.current = null;
      });
  }, [lastScan, keepPush, queuePush]);

  /** Drop the socket and reconnect, optionally to a newly preferred server. */
  const reconnect = useCallback(async () => {
    const current = sessionRef.current;
    if (!current) return;
    const gen = sessionGenRef.current;
    setBusy("Reconnecting…");
    try {
      // The new server first: one that cannot be reached leaves the wallet on
      // the connection that works.
      const { client, endpoint } = await connect(
        current.secrets.network,
        getPreferredServer() || undefined,
        (url) => setBusy(`Connecting to ${url.replace("wss://", "")}…`),
      );
      let scan;
      try {
        scan = await scanWallet(client, current.wallet, {
          onProgress: setBusy,
        });
      } catch (e) {
        closeForGood(client);
        throw e;
      }
      try {
        await watchRef.current?.dispose();
      } catch {
        /* ignore */
      }
      // Locked meanwhile: drop the new connection, change nothing.
      if (gen !== sessionGenRef.current) {
        closeForGood(client);
        return;
      }
      watchRef.current = null;
      // For good: the SDK's reconnect timer reopens a client closed the plain way.
      try {
        closeForGood(current.client);
      } catch {
        /* ignore */
      }
      sessionGenRef.current++; // an older scan must not undo the switch
      resetChecks();
      setRefreshError("");
      const next = { ...current, client, endpoint, scan };
      setSession(next);
      void hydrateHistory(next);
      void hydratePrice();
      void hydrateTokens(next);
      void establishWatch(next);
    } finally {
      setBusy("");
    }
  }, [hydrateHistory, hydratePrice, establishWatch, hydrateTokens, resetChecks]);

  const lock = useCallback(() => {
    const current = sessionRef.current;
    // Work still running for this session must not put it back.
    sessionGenRef.current++;
    watchEpochRef.current++; // a watch still being set up is dropped
    // Stop push subscriptions before the socket goes away, so nothing tries to
    // unsubscribe over a closed connection.
    void watchRef.current?.dispose();
    watchRef.current = null;
    closeTipPeers();
    pushCheckedRef.current = false; // the next unlock asks the phone again
    // Now, not in the effect that follows: after an auto-lock it runs a task later.
    namesCheckRef.current?.running?.abort();
    if (current) {
      try {
        // For good: a plain close() lets a running re-scan reconnect.
        closeForGood(current.client);
      } catch {
        /* ignore */
      }
    }
    setSession(null);
    show(openTab("home"));
    setScanning(false);
    setHasExisting(hasVault());
    resetChecks();
    setRefreshError("");
    // Token state is session-scoped: nothing survives the lock.
    tokenEpochRef.current++; // invalidate any in-flight token scan
    setTokens([]);
    setTokensScanning(false);
    setTokensError(false);
    setLockedPhotons(0n);
    setSelectedToken(null);
  }, [resetChecks, show]);

  /** Delete the wallet and everything the app stored, then start again. */
  const deleteWallet = useCallback(async () => {
    setBusy("Deleting the wallet…");
    // Drop the Keystore-wrapped copy too, so a deleted wallet cannot be
    // reopened through the biometric prompt.
    await disableBiometricUnlock();
    deleteVault();
    pushStopRef.current = true;
    lock(); // an open wallet would go on writing its caches during the wait
    const askGoogle = markPushOff();
    const unregistered = (async () => {
      // The server must get the unregister last. Both have their own time limit.
      if (pushRequestRef.current) await pushRequestRef.current;
      await finishPushOff(askGoogle);
    })().catch(() => undefined);
    // Everything else the app stored: preferences, server lists, the price cache
    // and the token cache, which shows what the wallet held. Now, in case the app
    // is closed during the wait, and again for an answer that came in since.
    clearStorageKeepingPending();
    setThemeState("system"); // its setting went with the rest
    await paymentRecordStore.clear().catch(() => undefined);
    await unregistered;
    clearStorageKeepingPending();
    await paymentRecordStore.clear().catch(() => undefined);
    window.location.reload();
  }, [finishPushOff, lock, markPushOff]);

  // Auto-lock: the wallet locks itself as soon as the app leaves the foreground
  // (or after a grace period, if the user has chosen one in Settings). Coming
  // back therefore always lands on the Unlock screen, which offers the biometric
  // prompt or the passphrase — the decrypted mnemonic does not survive the trip.
  useAutoLock({
    enabled: session !== null,
    thresholdMs: autoLockMs,
    onLock: lock,
  });

  // L1: block screenshots/screen recording app-wide, not only on seed screens.
  // The refcount in screenSecurity.ts means seed screens stay protected even
  // when the user has opted out here (for sharing a receive QR, say).
  useEffect(() => {
    if (allowScreenshots) return;
    // Paired with the release below even if it fails; a failure here leaves
    // the seed screens to refuse on their own.
    void acquireSecureScreen().catch(() => undefined);
    return () => {
      void releaseSecureScreen();
    };
  }, [allowScreenshots]);

  // Tear the socket down on unmount.
  useEffect(() => {
    return () => {
      void watchRef.current?.dispose();
      try {
        sessionRef.current?.client.close();
      } catch {
        /* ignore */
      }
    };
  }, []);

  if (!booted) {
    return <Splash />;
  }

  if (!session) {
    // Unlock and Onboarding stay mounted under the busy sheet. A splash screen
    // in their place threw away the error a failed connection reports.
    return (
      <>
        {hasExisting ? (
          <Unlock
            notice={startError}
            onUnlock={async (passphrase) => {
              setStartError("");
              const secrets = await unlockVault(passphrase);
              await openWallet(secrets);
            }}
            onBiometricUnlock={async () => {
              setStartError("");
              const secrets = await unlockWithBiometric();
              await openWallet(secrets);
            }}
            onDelete={deleteWallet}
          />
        ) : (
          <Onboarding
            onReady={async (secrets) => {
              // The vault is saved by now, so the way back in is Unlock, even
              // when the wallet cannot connect; never setup again.
              try {
                await openWallet(secrets);
              } catch (e) {
                setStartError(`Your wallet is saved. ${(e as Error).message}`);
              } finally {
                setHasExisting(true);
              }
            }}
          />
        )}
        {busy && <BusySheet message={busy} />}
      </>
    );
  }

  // The session handed to screens carries the token layer, merged from state
  // (this object is display-only — sessionRef keeps the raw scan base).
  // `session` is a Session here: the `if (!session)` branch already returned.
  const enrichedSession: Session = {
    ...session,
    tokens,
    tokensScanning,
    tokensError,
    lockedPhotons,
  };

  const nav = {
    session: enrichedSession,
    go: (next: Screen) => show(pushScreen(stackRef.current, next)),
    back,
    openTab: (tab: Tab, page?: SettingsPage) => {
      setSettingsPage(page ?? null);
      show(openTab(tab));
    },
    sendTo: (text: string) => show(pushScreen(stackRef.current, "send"), text),
    refresh,
    lock,
    reconnect,
    switchDerivation,
    busy,
    refreshError,
    history,
    pulse,
    historyTotal,
    historyMissing: history?.length === 0 && !historyKnown,
    tipDrift,
    reloadMissed,
    spv: spv
      ? { ok: spv.ok, tip: spv.tip, checked: spv.checked, reason: spv.reason }
      : null,
    spvProofs,
    allowScreenshots,
    setAllowScreenshots,
    autoLockMs,
    setAutoLockMs,
    price,
    fiatEnabled,
    setFiatEnabled,
    theme,
    setTheme,
    hideBalance,
    setHideBalance,
    nameLookups,
    setNameLookups,
    showMyNames,
    setShowMyNames,
    // Matched to the wallet here, so no render shows another wallet's names.
    ownNames: namesOn && foundNames?.wallet === session.wallet ? shownNames(foundNames, Date.now()) : [],
    push,
    pushBusy,
    setPush,
    deleteWallet,
    tokens,
    tokensScanning,
    tokensError,
    lockedPhotons,
    openToken,
    openTokenSend,
  };

  const bar = barVisible(screen);

  return (
    <div className={bar ? "screen with-bar" : "screen"}>
      {screen === "home" && <Home nav={nav} />}
      {screen === "receive" && <Receive nav={nav} />}
      {screen === "send" && <Send nav={nav} initialTo={sendText} />}
      {screen === "settings" && <Settings nav={nav} page={settingsPage} setPage={setSettingsPage} />}
      {screen === "tokens" && <Tokens nav={nav} />}
      {screen === "activity" && <Activity nav={nav} />}
      {screen === "tokenDetail" &&
        (selectedToken ? (
          <TokenDetail nav={nav} token={selectedToken} />
        ) : (
          <Home nav={nav} />
        ))}
      {screen === "tokenSend" &&
        (selectedToken ? (
          <TokenSend nav={nav} token={selectedToken} initialTo={sendText} />
        ) : (
          <Home nav={nav} />
        ))}
      {bar && !scanning && (
        <TabBar current={screen} canScan={canScan} onTab={nav.openTab} onScan={() => setScanning(true)} />
      )}
      {scanning && (
        <Scan
          onResult={(text) => {
            setScanning(false);
            const scanned = parseRecipient(text);
            // On a token's page a code says who gets that token. One that asks for
            // an amount means RXD.
            if (
              screen === "tokenDetail" &&
              selectedToken &&
              scanned.kind !== "invalid" &&
              scanned.amount === undefined
            ) {
              // Not openTokenSend: a re-scan may have replaced this `selectedToken` meanwhile.
              show(pushScreen(stackRef.current, "tokenSend"), text);
            } else {
              nav.sendTo(text);
            }
          }}
          onClose={() => setScanning(false)}
        />
      )}
      {busy && <BusySheet message={busy} />}
    </div>
  );
}

function BusySheet({ message }: { message: string }) {
  // It cannot be left: Back does nothing.
  useBack(true, () => true);
  const sheet = useSheetFocus(true);
  return (
    <div className="sheet-backdrop">
      <div ref={sheet} className="sheet center" tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="busy-title">
        <div className="spin" />
        <div id="busy-title" style={{ color: "var(--text-dim)", fontSize: "var(--text-sm)" }}>{message}</div>
      </div>
    </div>
  );
}

function Splash() {
  return (
    <div className="app">
      <div className="splash">
        <BrandMark />
        <div>
          <div style={{ fontWeight: 700, fontSize: "var(--text-xl)" }}>Lumen RXD Wallet</div>
          <div style={{ color: "var(--text-faint)", fontSize: "var(--text-sm)" }}>
            Non-custodial · RXD
          </div>
        </div>
        <div className="spin" />
      </div>
    </div>
  );
}
