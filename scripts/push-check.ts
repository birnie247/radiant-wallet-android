/**
 * Offline unit checks for payment notifications: which hashes are registered,
 * when, the two requests and the stored state.
 *
 * Built with vite.push-check.config.ts and run on node, the same way as
 * scripts/names-check.ts.
 */
import { addressToScriptHash, HDWallet, type DerivedKey } from "@radiant-core/sdk";
import { tokenScriptHashesFor } from "../src/lib/glyphs";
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
  PUSH_MAX_HASHES,
  PUSH_REGISTER_URL,
  PUSH_UNREGISTER_URL,
  registerPush,
  registrationDue,
  savePushAsked,
  savePushEnabled,
  savePushState,
  unregisterPush,
  type PushState,
  type PushTry,
} from "../src/lib/push";
import type { ScannedAddress } from "../src/lib/wallet";

let failures = 0;
function check(label: string, ok: boolean, detail = "") {
  console.log(`${ok ? "  OK  " : "  FAIL"} ${label}${detail ? "  " + detail : ""}`);
  if (!ok) failures++;
}

const entry = (address: string, index: number, used: boolean, change = 0): ScannedAddress => ({
  key: { address, index } as DerivedKey,
  used,
  change,
});

// ------------------------------------------------------------- the hashes ---

// The same vectors are in the watcher's tests: both sides must hash alike.
const VECTORS = [
  {
    address: "1LAqH9fn6mSUCPCQ49Kx3SR4xq4ibLqxDH",
    hashes: [
      "b51899d1813804980deac2fe4e75969c7deb0f5d9c59f755a59dd699161f1fa5",
      "9443716242f165fc7a6c16d377ee63967f10eb9262b7ab096e79eea5f1e54483",
      "dbce65013469539d97e551f67a39a59d7d9096e71d02a41efbcd51ed88ff78d0",
    ],
  },
  {
    address: "18qiat9Kff5niCcincht6efD8HhFfzL1AJ",
    hashes: [
      "59dea47da05ec1d2ecf6ed312b523926c7ac1058860dcf2bfe3338ce4495d1e6",
      "35a5086c3a1eeb7c36de2517b59e20584cc6ff228fad3f1f72cfee12764d2d49",
      "a93b6ea0d73421149eca1b05f6ecbbd5aa0dde528dbd370ccf187fecbb945624",
    ],
  },
];
for (const { address, hashes } of VECTORS) {
  const got = hashesToRegister([entry(address, 0, true)]);
  check(`vector ${address.slice(0, 6)}: plain, NFT, token`, got.join() === hashes.join(), got.join(" "));
}

const wallet = HDWallet.fromMnemonic(
  "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about",
);
const derived = (index: number, used: boolean, change = 0): ScannedAddress => ({
  key: wallet.deriveKey(index, change as 0 | 1),
  used,
  change,
});
/** The three hashes of each entry's address, in the order given. */
const hashesOf = (...entries: ScannedAddress[]) =>
  entries.flatMap(({ key }) => [
    addressToScriptHash(key.address),
    ...tokenScriptHashesFor(key.address).map((t) => t.hash),
  ]);

{
  // The change chain first, so that receive before change is the sort's doing.
  // Four unused in all.
  const [r0, r1, r2] = [derived(0, true), derived(1, true), derived(2, true)];
  const [r3, r4] = [derived(3, false), derived(4, false)];
  const [c0, c1] = [derived(0, true, 1), derived(1, true, 1)];
  const [c2, c3] = [derived(2, false, 1), derived(3, false, 1)];
  const got = hashesToRegister([c0, c1, r0, r1, r2, r3, r4, c2, c3]);
  // watchTargets watches three unused addresses, so c3 is not one of them.
  check(
    "unused targets first, then used from the highest index down, receive before change",
    got.join() === hashesOf(r3, r4, c2, r2, r1, c1, r0, c0).join(),
  );
  check("three hashes per address", got.length === 8 * 3, String(got.length));
  const twice = hashesToRegister([r0, r0, r3, r3]);
  check("no hash twice", twice.join() === hashesOf(r3, r0).join(), String(twice.length));
}
{
  const used = Array.from({ length: 250 }, (_, i) => derived(i, true));
  const got = hashesToRegister(used);
  check("250 used addresses give exactly 600 hashes", got.length === 600 && PUSH_MAX_HASHES === 600, String(got.length));
  check("the oldest used addresses are the ones left out", got.join() === hashesOf(...used.slice(50).reverse()).join());
  const unused = derived(250, false);
  const withUnused = hashesToRegister([...used, unused]);
  check(
    "an unused target is kept when the list is cut",
    withUnused.join() === hashesOf(unused, ...used.slice(51).reverse()).join(),
  );
}

// ------------------------------------------------------------- the digest ---

{
  const [a, b, c] = ["a".repeat(64), "b".repeat(64), "c".repeat(64)];
  const list = [b, a];
  const digest = await digestOf(list);
  check("digest: 64 hex", /^[0-9a-f]{64}$/.test(digest), digest);
  check("digest: the same in another order", digest === (await digestOf([a, b])));
  check("digest: the list given is not reordered", list[0] === b);
  check("digest: differs when one hash differs", digest !== (await digestOf([a, c])));
}

// ----------------------------------------------------------- when it is due ---

{
  const NOW = 1_800_000_000_000;
  const DAY = 24 * 60 * 60_000;
  const state = (at: number): PushState => ({ token: "t", digest: "d", at });
  const tried = (at: number, refused = false): PushTry => ({ token: "t", digest: "d", at, refused });
  const due = (s: PushState | null, l: PushTry | null, token = "t", digest = "d") =>
    registrationDue(s, l, token, digest, NOW);

  check("due: nothing accepted yet", due(null, null));
  check("not due: accepted 6 days ago", !due(state(NOW - 6 * DAY), null));
  check("due: accepted 7 days ago", due(state(NOW - 7 * DAY), null));
  check("due: the push address changed", due(state(NOW - DAY), null, "u"));
  check("due: the hash list changed", due(state(NOW - DAY), null, "t", "e"));
  check("not due: a try 59 seconds ago", !due(null, tried(NOW - 59_000)));
  check("due: a try 60 seconds ago", due(null, tried(NOW - 60_000)));
  check("not due: a change within a minute of a try", !due(state(NOW - DAY), tried(NOW - 59_000), "u"));
  check("due: the clock is behind the last accepted time", due(state(NOW + DAY), null));
  check("due: the clock is behind the last try", due(state(NOW - DAY), tried(NOW + DAY)));
  check(
    "not due: refused, same push address and list, whatever the time",
    [NOW - 1000, NOW - 60_000, NOW - 365 * DAY, NOW + DAY].every(
      (at) => !due(null, tried(at, true)) && !due(state(NOW - 30 * DAY), tried(at, true)),
    ),
  );
  check("due: refused, then the hash list changed", due(null, tried(NOW - 60_000, true), "t", "e"));
  check("due: refused, then the push address changed", due(null, tried(NOW - 60_000, true), "u"));
}

// ------------------------------------------------------------- the requests ---

type Sent = { url: string; init: RequestInit };
/** A fetch that answers with this status, or fails; it records what it was asked. */
const answering = (status: number | "network" | "silent", body = '{"watching":2}') => {
  const sent: Sent[] = [];
  const fetchImpl = (async (input: unknown, init: RequestInit = {}) => {
    sent.push({ url: String(input), init });
    if (status === "network") throw new TypeError("fetch failed");
    if (status === "silent") {
      return new Promise<Response>((_, reject) =>
        init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))),
      );
    }
    return new Response(body, { status });
  }) as typeof fetch;
  return { fetchImpl, sent };
};
/** Bodies that do not say how many hashes are watched: a 200 with one is not the server's answer. */
const NOT_ACCEPTED = ["", "<html>Sign in</html>", "null", "7", "[]", "{}", '{"watching":"2"}', '{"watching":null}'];
/** How both requests must go out: nothing beyond these, so no headers either. */
const sentAs = (sent: Sent[], url: string, body: string) => {
  if (sent.length !== 1) return false;
  const { init } = sent[0];
  return (
    sent[0].url === url &&
    Object.keys(init).sort().join() === "body,cache,method,redirect,signal" &&
    init.method === "POST" &&
    init.body === body &&
    init.cache === "no-store" &&
    init.redirect === "error"
  );
};

{
  const hashes = ["a".repeat(64), "b".repeat(64)];
  const ok = answering(200);
  const result = await registerPush("tok:1", hashes, { fetchImpl: ok.fetchImpl });
  check(
    "register: the request",
    PUSH_REGISTER_URL === "https://rxdexplorer.com/api/push/register" &&
      sentAs(ok.sent, PUSH_REGISTER_URL, `{"token":"tok:1","hashes":["${hashes[0]}","${hashes[1]}"]}`),
    String(ok.sent[0]?.init.body),
  );
  check("register: 200 is ok", result === "ok", result);
  for (const [status, expected] of [
    [400, "refused"],
    [429, "unavailable"],
    [502, "unavailable"],
    [503, "unavailable"],
    ["network", "unavailable"],
    ["silent", "unavailable"],
  ] as const) {
    const got = await registerPush("t", hashes, { fetchImpl: answering(status).fetchImpl, timeoutMs: 20 });
    check(`register: ${status} is ${expected}`, got === expected, got);
  }
  for (const body of NOT_ACCEPTED) {
    const got = await registerPush("t", hashes, { fetchImpl: answering(200, body).fetchImpl });
    check(`register: 200 with ${JSON.stringify(body)} is unavailable`, got === "unavailable", got);
  }
}
{
  const ok = answering(200, '{"watching":0}');
  const result = await unregisterPush("tok:1", { fetchImpl: ok.fetchImpl });
  check(
    "unregister: the request",
    PUSH_UNREGISTER_URL === "https://rxdexplorer.com/api/push/unregister" &&
      sentAs(ok.sent, PUSH_UNREGISTER_URL, '{"token":"tok:1"}'),
    String(ok.sent[0]?.init.body),
  );
  check("unregister: 200 is true", result === true);
  check("unregister: 400 is true, there is nothing to forget",
    (await unregisterPush("t", { fetchImpl: answering(400).fetchImpl })) === true);
  for (const body of NOT_ACCEPTED) {
    const told = await unregisterPush("t", { fetchImpl: answering(200, body).fetchImpl });
    check(`unregister: 200 with ${JSON.stringify(body)} is false`, told === false);
  }
  for (const status of [204, 429, 502, 503, "network", "silent"] as const) {
    // A 204 answer may not carry a body.
    const fetchImpl =
      status === 204 ? ((async () => new Response(null, { status })) as typeof fetch) : answering(status).fetchImpl;
    check(`unregister: ${status} is false`, (await unregisterPush("t", { fetchImpl, timeoutMs: 20 })) === false);
  }
}

// ----------------------------------------------------------------- storage ---

{
  const g = globalThis as unknown as { localStorage: unknown };
  const stored = new Map<string, string>();
  g.localStorage = {
    getItem: (k: string) => stored.get(k) ?? null,
    setItem: (k: string, v: string) => void stored.set(k, v),
    removeItem: (k: string) => void stored.delete(k),
    clear: () => stored.clear(),
  };

  check("storage: off and nothing when empty",
    loadPushEnabled() === false && loadPushState() === null && loadPendingUnregisters().length === 0 && loadPushAsked() === false);
  savePushEnabled(true);
  const on = loadPushEnabled();
  savePushEnabled(false);
  check("storage: the switch round-trips", on === true && loadPushEnabled() === false);

  const state: PushState = { token: "tok", digest: "d".repeat(64), at: 1_800_000_000_000 };
  savePushState(state);
  check("storage: the state round-trips", JSON.stringify(loadPushState()) === JSON.stringify(state));
  savePushState({ ...state, hashes: ["a".repeat(64)] } as PushState);
  check("storage: only the three fields of the state are stored",
    [...stored.values()].every((v) => !v.includes("a".repeat(64))));
  savePushState(null);
  check("storage: the state is forgotten", loadPushState() === null && stored.size === 1, [...stored.keys()].join());

  addPendingUnregister("old:1");
  addPendingUnregister("old:2");
  addPendingUnregister("old:1");
  check("storage: pending unregisters are kept, each once", loadPendingUnregisters().sort().join() === "old:1,old:2");
  dropPendingUnregister("other");
  dropPendingUnregister("old:1");
  check("storage: one is forgotten without the other", loadPendingUnregisters().join() === "old:2");
  dropPendingUnregister("old:2");
  check("storage: the last one leaves no key", loadPendingUnregisters().length === 0 && !stored.has("rxd.push.unregister"));

  savePushAsked(true);
  check("storage: that Google was asked is a flag, and round-trips",
    loadPushAsked() && stored.get("rxd.push.asked") === "1", [...stored].join(" "));
  savePushAsked(false);
  check("storage: and leaves no key when cleared", !loadPushAsked() && !stored.has("rxd.push.asked"));

  check("storage: the keys are rxd. keys", [...stored.keys()].every((k) => k.startsWith("rxd.push.")));

  savePushEnabled(true);
  savePushState(state);
  addPendingUnregister("old");
  savePushAsked(true);
  stored.set("rxd.wallet.vault.v1", "x");
  const pendingKey = [...stored].find(([, v]) => v === "old")![0];
  clearStorageKeepingPending();
  check("clearing: only the pending unregister and the asked flag are kept",
    stored.size === 2 && stored.get(pendingKey) === "old" && loadPushAsked(), [...stored.keys()].join());
  savePushAsked(false);
  stored.set("rxd.wallet.vault.v1", "x");
  clearStorageKeepingPending();
  check("clearing: a flag that is not set is not made", stored.size === 1 && loadPendingUnregisters().join() === "old",
    [...stored.keys()].join());
  dropPendingUnregister("old");
  stored.set("rxd.wallet.vault.v1", "x");
  clearStorageKeepingPending();
  check("clearing: with nothing pending, nothing is left", stored.size === 0, [...stored.keys()].join());

  savePushState(state);
  const stateKey = [...stored.keys()][0];
  for (const bad of ["", "not json", "null", "7", "[]", '{"token":"t","digest":"d"}',
    '{"token":1,"digest":"d","at":1}', '{"token":"t","digest":"d","at":"1"}']) {
    stored.set(stateKey, bad);
    check(`storage: a stored state of ${JSON.stringify(bad)} reads as none`, loadPushState() === null);
  }
  savePushEnabled(true);
  const enabledKey = [...stored.keys()].find((k) => k !== stateKey)!;
  stored.set(enabledKey, "garbage");
  check("storage: an unreadable switch value reads as off", loadPushEnabled() === false);

  const broken = () => {
    throw new Error("storage unavailable");
  };
  g.localStorage = { getItem: broken, setItem: broken, removeItem: broken, clear: broken };
  check("storage: a storage error reads as off and nothing",
    loadPushEnabled() === false && loadPushState() === null && loadPendingUnregisters().length === 0 && loadPushAsked() === false);
  let threw = false;
  try {
    savePushEnabled(true);
    savePushState(state);
    savePushState(null);
    addPendingUnregister("t");
    dropPendingUnregister("t");
    savePushAsked(true);
    clearStorageKeepingPending();
  } catch {
    threw = true;
  }
  check("storage: a storage error is not thrown", !threw);
}

// ------------------------------------------------------------------- end ---

console.log(failures === 0 ? "\nALL PUSH CHECKS PASSED" : `\n${failures} check(s) FAILED`);
process.exit(failures === 0 ? 0 : 1);
