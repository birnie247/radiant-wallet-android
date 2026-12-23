/**
 * Payment notifications: what to register with the developer's server, and when.
 *
 * The server is given the phone's push address and hashes of the wallet's
 * addresses, the same ones the open app watches. No address and no address
 * hash is ever stored on the phone.
 */
import { addressToScriptHash } from "@radiant-core/sdk";
import { tokenScriptHashesFor } from "./glyphs";
import { watchTargets } from "./liveUpdates";
import type { ScannedAddress } from "./wallet";
import { LOOKUP_TIMEOUT_MS } from "./waveNames";

export const PUSH_REGISTER_URL = "https://rxdexplorer.com/api/push/register";
export const PUSH_UNREGISTER_URL = "https://rxdexplorer.com/api/push/unregister";
export const PUSH_MAX_HASHES = 600;

const HASHES_PER_ADDRESS = 3;
const RETRY_AFTER_MS = 60_000;
const REFRESH_AFTER_MS = 7 * 24 * 60 * 60_000;

/** Unused watch targets first, then used addresses from the newest to the oldest, cut at 600 hashes. */
export function hashesToRegister(addresses: ScannedAddress[]): string[] {
  const used = addresses
    .filter((a) => a.used)
    .sort((a, b) => b.key.index - a.key.index || a.change - b.change)
    .map((a) => a.key.address);
  const unused = watchTargets(addresses).filter((address) => !used.includes(address));
  return [...new Set([...unused, ...used])]
    .slice(0, PUSH_MAX_HASHES / HASHES_PER_ADDRESS)
    .flatMap((address) => [addressToScriptHash(address), ...tokenScriptHashesFor(address).map((t) => t.hash)]);
}

/** SHA-256 hex of the sorted list: tells whether the list changed without storing it. */
export async function digestOf(hashes: readonly string[]): Promise<string> {
  const bytes = new TextEncoder().encode([...hashes].sort().join());
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The last registration the server accepted. */
export type PushState = { token: string; digest: string; at: number };
/** The last registration tried, accepted or not. */
export type PushTry = { token: string; digest: string; at: number; refused: boolean };

export function registrationDue(
  state: PushState | null,
  lastTry: PushTry | null,
  token: string,
  digest: string,
  now: number,
): boolean {
  if (lastTry) {
    // The same request would be refused again.
    if (lastTry.refused && lastTry.token === token && lastTry.digest === digest) return false;
    // The clock was set back: how long ago the try was is unknown.
    if (now < lastTry.at) return true;
    if (now - lastTry.at < RETRY_AFTER_MS) return false;
  }
  if (!state || state.token !== token || state.digest !== digest) return true;
  return now < state.at || now - state.at >= REFRESH_AFTER_MS;
}

type RequestOptions = { fetchImpl?: typeof fetch; timeoutMs?: number };

/**
 * "ok" only for the server's own answer, which says how many hashes it watches:
 * a 200 from anything in between is no answer, as is none in time.
 */
async function post(url: string, body: unknown, options: RequestOptions): Promise<"ok" | "refused" | "unavailable"> {
  const fetchImpl = options.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? LOOKUP_TIMEOUT_MS);
  try {
    // No Content-Type: the string body goes as text/plain, which needs no preflight.
    // No redirects: the push address and hashes go to this URL and nowhere else.
    const res = await fetchImpl(url, {
      method: "POST",
      body: JSON.stringify(body),
      cache: "no-store",
      redirect: "error",
      signal: controller.signal,
    });
    if (res.status === 400) return "refused";
    if (res.status !== 200) return "unavailable";
    return typeof (await res.json()).watching === "number" ? "ok" : "unavailable";
  } catch {
    return "unavailable";
  } finally {
    clearTimeout(timer);
  }
}

export function registerPush(
  token: string,
  hashes: readonly string[],
  options: RequestOptions = {},
): Promise<"ok" | "refused" | "unavailable"> {
  return post(PUSH_REGISTER_URL, { token, hashes }, options);
}

/**
 * True once the server has answered and does not keep this phone: accepted, or 400,
 * as it holds nothing for a push address it refuses. Anything else is false: try again.
 */
export async function unregisterPush(token: string, options: RequestOptions = {}): Promise<boolean> {
  return (await post(PUSH_UNREGISTER_URL, { token }, options)) !== "unavailable";
}

const ENABLED_KEY = "rxd.push.enabled";
const STATE_KEY = "rxd.push.state";
const PENDING_KEY = "rxd.push.unregister";
const ASKED_KEY = "rxd.push.asked";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* ignore storage failure */
  }
}

export const loadPushEnabled = (): boolean => read(ENABLED_KEY) === "1";
export const savePushEnabled = (on: boolean): void => write(ENABLED_KEY, on ? "1" : "0");

export function loadPushState(): PushState | null {
  try {
    const { token, digest, at } = JSON.parse(read(STATE_KEY) ?? "null") as Partial<PushState>;
    return typeof token === "string" && typeof digest === "string" && typeof at === "number"
      ? { token, digest, at }
      : null;
  } catch {
    return null;
  }
}

export function savePushState(state: PushState | null): void {
  // Field by field, so that nothing else handed in is ever stored.
  write(STATE_KEY, state && JSON.stringify({ token: state.token, digest: state.digest, at: state.at }));
}

/**
 * The push addresses the server is still to be told to forget, in one key with
 * spaces between them. More than one only when the switch was turned on and off
 * again before the server could be told.
 */
export const loadPendingUnregisters = (): string[] => (read(PENDING_KEY) ?? "").split(" ").filter(Boolean);
export function addPendingUnregister(token: string): void {
  write(PENDING_KEY, [...new Set([...loadPendingUnregisters(), token])].join(" "));
}
export function dropPendingUnregister(token: string): void {
  write(PENDING_KEY, loadPendingUnregisters().filter((t) => t !== token).join(" ") || null);
}

/**
 * Google was asked for a push address, and with the switch off it is still to be
 * given up: until then Google's library may fetch one by itself.
 */
export const loadPushAsked = (): boolean => read(ASKED_KEY) === "1";
export const savePushAsked = (asked: boolean): void => write(ASKED_KEY, asked ? "1" : null);

/**
 * Clears the app's storage the way a wallet deletion does, keeping only what is
 * still pending: any unregister, and giving the push address up.
 */
export function clearStorageKeepingPending(): void {
  const pending = read(PENDING_KEY);
  const asked = loadPushAsked();
  try {
    localStorage.clear();
  } catch {
    /* ignore storage failure */
  }
  write(PENDING_KEY, pending);
  savePushAsked(asked);
}
