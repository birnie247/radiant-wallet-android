/**
 * Offline unit checks for the 1.6 scan-and-pay-a-name work.
 *
 * Built with vite.names-check.config.ts and run on node, the same way as
 * scripts/glyph-helper-check.ts. Each task appends its own section below;
 * the final "ALL NAME CHECKS PASSED" line and the exit code stay at the end.
 */
import { parseRecipient, type Recipient } from "../src/lib/recipient";
import {
  beginSystemPrompt,
  isSystemPromptOpen,
  lastSystemPromptEnd,
  systemPromptRemainingMs,
} from "../src/lib/systemPrompt";
import { checkAddress } from "../src/lib/wallet";
import { loadNameLookups, resolveName, sameResolution, type NameResolution } from "../src/lib/waveNames";

let failures = 0;
function check(label: string, ok: boolean, detail = "") {
  console.log(`${ok ? "  OK  " : "  FAIL"} ${label}${detail ? "  " + detail : ""}`);
  if (!ok) failures++;
}

const A = "18qiat9Kff5niCcincht6efD8HhFfzL1AJ";

// ----------------------------------------------------------- parseRecipient -

const isAddress = (r: Recipient, amount?: bigint) =>
  r.kind === "address" &&
  r.address === A &&
  r.amount === amount &&
  ("amount" in r) === (amount !== undefined);
const isName = (r: Recipient, name: string, amount?: bigint) =>
  r.kind === "name" &&
  r.name === name &&
  r.amount === amount &&
  ("amount" in r) === (amount !== undefined);
const invalidWith = (input: string, part = "") => {
  const r = parseRecipient(input);
  return r.kind === "invalid" && r.reason.length > 0 && r.reason.includes(part);
};

check("a bare address", isAddress(parseRecipient(A)));
check("an address with spaces and a newline around it", isAddress(parseRecipient("  " + A + "\n")));
check("radiant: link", isAddress(parseRecipient(`radiant:${A}`)));
check("RADIANT: link", isAddress(parseRecipient(`RADIANT:${A}`)));
check("label and message are ignored", isAddress(parseRecipient(`Radiant:${A}?label=Shop&message=hi`)));
check("amount 1.5", isAddress(parseRecipient(`radiant:${A}?amount=1.5`), 150_000_000n));
check("amount 0.00000001", isAddress(parseRecipient(`radiant:${A}?amount=0.00000001`), 1n));
for (const bad of ["", "0", "abc", "-1", "1e3", "1,5", "1.123456789"]) {
  check(`amount=${JSON.stringify(bad)} is invalid`, invalidWith(`radiant:${A}?amount=${bad}`));
}
check("two amounts are invalid", invalidWith(`radiant:${A}?amount=1&amount=2`));
check("a req- parameter is invalid", invalidWith(`radiant:${A}?req-foo=1`), "");
check("req- reason says the wallet does not understand it", invalidWith(`radiant:${A}?req-foo=1`, "does not understand"));
check("radiant: with nothing is invalid", invalidWith("radiant:"));
check("radiant:// is invalid", invalidWith(`radiant://${A}`));
check("a link target with stray whitespace is invalid", invalidWith(`radiant: ${A}`));

check("ryan.rxd", isName(parseRecipient("ryan.rxd"), "ryan.rxd"));
check("Ryan.RXD is lowercased", isName(parseRecipient("Ryan.RXD"), "ryan.rxd"));
check("RYAN.RXD is ryan.rxd", isName(parseRecipient("RYAN.RXD"), "ryan.rxd"));
check("a Kelvin sign is not read as k", invalidWith("\u212Aryan.rxd"));
check(" ryan.rxd  trimmed", isName(parseRecipient(" ryan.rxd "), "ryan.rxd"));
check("name in a link with an amount", isName(parseRecipient("radiant:ryan.rxd?amount=2"), "ryan.rxd", 200_000_000n));
check("a.rxd (1-character label)", isName(parseRecipient("a.rxd"), "a.rxd"));
check("a-b.rxd", isName(parseRecipient("a-b.rxd"), "a-b.rxd"));
const l63 = "a".repeat(63);
check("63-character label", isName(parseRecipient(`${l63}.rxd`), `${l63}.rxd`));
for (const bad of ["ab.rxd", "-ab.rxd", "ab-.rxd", "a_b.rxd", `${"a".repeat(64)}.rxd`, ".rxd"]) {
  check(`${bad.length > 20 ? bad.slice(0, 8) + "…" : bad} is invalid`, invalidWith(bad));
}
check("mail.alice.rxd: names inside names", invalidWith("mail.alice.rxd", "names inside names"));
check("Cyrillic look-alike", invalidWith("r\u0443an.rxd"));
check("zero-width space", invalidWith("ryan.rxd\u200b"));
check("NUL inside a name", invalidWith("ry\u0000an.rxd"));
check("bare word is not a name", invalidWith("ryan") && parseRecipient("ryan").kind !== "name");

check("bitcoin: link", invalidWith("bitcoin:1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa", "Bitcoin"));
check("bitcoincash: link", invalidWith("bitcoincash:qpm2qsznhks23z7629mms6s4cwef74vcwvy22gdx6a", "Bitcoin Cash"));
check("ethereum: link", invalidWith("ethereum:0x52908400098527886E0F7030069857D2E4169EE7", "Ethereum"));
check("bare 0x address", invalidWith("0x52908400098527886E0F7030069857D2E4169EE7", "Ethereum"));
check("bc1 address", invalidWith("bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq", "Bitcoin"));
check("https link", invalidWith("https://example.com/pay", "web link"));

const p2sh = "3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy";
const p2shCheck = checkAddress(p2sh);
check("P2SH passes checkAddress's message through",
  !p2shCheck.ok && invalidWith(p2sh, p2shCheck.error));
const testnet = "mipcBbFg9gMiCh81Kj8tqqdgoZub1ZJRfn";
const testnetCheck = checkAddress(testnet);
check("testnet passes checkAddress's message through",
  !testnetCheck.ok && invalidWith(testnet, testnetCheck.error));
check("NUL inside an address", invalidWith(A.slice(0, 5) + "\u0000" + A.slice(5)));
check("empty", invalidWith(""));
check("spaces only", invalidWith("   "));
check("513 characters", invalidWith("x".repeat(513)));
{
  const t0 = performance.now();
  const r = parseRecipient("x".repeat(100_000));
  const ms = performance.now() - t0;
  check("100,000 characters is invalid and fast", r.kind === "invalid" && ms < 50, `${ms.toFixed(1)} ms`);
}

// ------------------------------------------------------------- resolveName -

const B = "1HVCkGptuE3Xpy1AHF7UzjA1ULMnLwbMoB";
const EXPLORER = "rxdexplorer.com";
const RADIANTCORE = "radiantcore.org";
const REG = (address: string, extra: Record<string, unknown> = {}) => ({
  name: "ryan",
  available: false,
  resolved: true,
  target: address,
  ...extra,
});
const UNREG = { name: "ryan", available: true, resolved: false };

type Reply = object | number | "hang" | "throw" | { text: string };

/** A fetchImpl that answers per host from a table, and records what it was asked. */
function fakeFetch(table: Record<string, Reply>) {
  const asked: string[] = [];
  const aborted: string[] = [];
  const inits: (RequestInit | undefined)[] = [];
  const fetchImpl = ((url: string, init?: RequestInit) => {
    asked.push(url);
    inits.push(init);
    const host = new URL(url).hostname;
    const reply = table[host];
    if (reply === "throw") return Promise.reject(new TypeError("network down"));
    if (reply === "hang") {
      return new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener("abort", () => {
          aborted.push(host);
          reject(new DOMException("aborted", "AbortError"));
        });
      });
    }
    if (typeof reply === "number") return Promise.resolve(new Response("{}", { status: reply }));
    if ("text" in reply) return Promise.resolve(new Response(reply.text, { status: 200 }));
    return Promise.resolve(new Response(JSON.stringify(reply), { status: 200 }));
  }) as unknown as typeof fetch;
  return { fetchImpl, asked, aborted, inits };
}

const resolveWith = (explorer: Reply, radiantcore: Reply, timeoutMs?: number) =>
  resolveName("ryan.rxd", {
    fetchImpl: fakeFetch({ [EXPLORER]: explorer, [RADIANTCORE]: radiantcore }).fetchImpl,
    timeoutMs,
  });
const both = (r: NameResolution) => r.status === "agreed" && r.answered.length === 2 &&
  r.answered.includes(EXPLORER) && r.answered.includes(RADIANTCORE);
const singleOn = (r: NameResolution, answered: string, silent: string, address = A) =>
  r.status === "single" && r.address === address &&
  r.answered.length === 1 && r.answered[0] === answered &&
  r.silent.length === 1 && r.silent[0] === silent;

{
  const r = await resolveWith(REG(A), REG(A));
  check("both agree", r.status === "agreed" && r.address === A && both(r) && r.inGrace === false);
}
{
  const r = await resolveWith(REG(A, { expires: 1836648000 }), REG(A, { expires: 1836600000 }));
  check("agreed: expires is the earlier one", r.status === "agreed" && r.expires === 1836600000);
}
{
  const r = await resolveWith(REG(A, { status: "grace" }), REG(A));
  check("agreed: grace on one side is grace", r.status === "agreed" && r.inGrace === true);
}
{
  const r = await resolveWith(REG(A), REG(B));
  check("two different addresses conflict", r.status === "conflict" && r.answers.length === 2 &&
    r.answers.some((a) => a.host === EXPLORER && a.address === A) &&
    r.answers.some((a) => a.host === RADIANTCORE && a.address === B));
}
{
  const r = await resolveWith(REG(A), UNREG);
  check("address against unregistered conflicts", r.status === "conflict" && r.answers.length === 2 &&
    r.answers.some((a) => a.host === RADIANTCORE && a.address === "unregistered"));
}
check("radiantcore 502 leaves a single", singleOn(await resolveWith(REG(A), 502), EXPLORER, RADIANTCORE));
check("explorer 404 leaves a single", singleOn(await resolveWith(404, REG(A)), RADIANTCORE, EXPLORER));
{
  const t0 = performance.now();
  const r = await resolveWith(REG(A), "hang", 50);
  const ms = performance.now() - t0;
  check("a hanging source times out into a single", singleOn(r, EXPLORER, RADIANTCORE) && ms < 1000,
    `${ms.toFixed(0)} ms`);
}
check("both unregistered", (await resolveWith(UNREG, UNREG)).status === "notfound");
check("unregistered and one thrown is notfound", (await resolveWith(UNREG, "throw")).status === "notfound");
check("500 and a throw is unavailable", (await resolveWith(500, "throw")).status === "unavailable");
check("a P2SH target is silence",
  (await resolveWith(REG(p2sh), REG(p2sh))).status === "unavailable");
check("a testnet target is silence on one side",
  singleOn(await resolveWith(REG(testnet), REG(A)), RADIANTCORE, EXPLORER));
check("a target with stray whitespace is silence on one side",
  singleOn(await resolveWith(REG(" " + A), REG(A)), RADIANTCORE, EXPLORER));
check("an empty object is silence", (await resolveWith({}, REG(A))).status === "single");
check("an error object is silence", (await resolveWith({ error: "x" }, REG(A))).status === "single");
check("resolved: false with an error is silence, not unregistered",
  singleOn(await resolveWith({ resolved: false, error: "x" }, REG(A)), RADIANTCORE, EXPLORER));
check("resolved: false alone on both is unavailable",
  (await resolveWith({ resolved: false }, { resolved: false })).status === "unavailable");
{
  const f = fakeFetch({ [EXPLORER]: REG(A), [RADIANTCORE]: REG(A) });
  await resolveName("ryan.rxd", { fetchImpl: f.fetchImpl });
  check("both lookups skip the HTTP cache",
    f.inits.length === 2 && f.inits.every((init) => init?.cache === "no-store"));
}
{
  const { target: _target, ...noTarget } = REG(A);
  check("no target and an empty zone is silence",
    (await resolveWith({ ...noTarget, zone: {} }, REG(A))).status === "single");
}
check("an HTML body is silence", (await resolveWith({ text: "<html>" }, REG(A))).status === "single");
{
  const r = await resolveWith(REG(A, { expires: "soon" }), REG(A));
  check("a non-numeric expires is ignored", r.status === "agreed" && r.expires === undefined);
}

{
  const f = fakeFetch({ [EXPLORER]: "hang", [RADIANTCORE]: "hang" });
  const pending = resolveName("ryan.rxd", { fetchImpl: f.fetchImpl, timeoutMs: 100 });
  check("both sources are asked before either answers",
    f.asked.length === 2 &&
      f.asked.includes("https://rxdexplorer.com/api/wave/resolve/ryan") &&
      f.asked.includes("https://radiantcore.org/api/wave/resolve/ryan"), f.asked.join(" "));
  const controller = new AbortController();
  const f2 = fakeFetch({ [EXPLORER]: "hang", [RADIANTCORE]: "hang" });
  const aborting = resolveName("ryan.rxd", { fetchImpl: f2.fetchImpl, signal: controller.signal, timeoutMs: 5000 });
  controller.abort();
  const rejected = await aborting.then(() => false, () => true);
  check("aborting the caller's signal rejects and aborts both requests",
    rejected && f2.aborted.length === 2, f2.aborted.join(" "));
  // Let the first pair run into their (short) timeout rather than leave timers.
  const done = await pending;
  check("two hung sources are unavailable after the timeout", done.status === "unavailable");
}

{
  const agreed = (address: string, answered = [EXPLORER, RADIANTCORE]): NameResolution =>
    ({ status: "agreed", address, inGrace: false, answered });
  const single: NameResolution = { status: "single", address: A, inGrace: false, answered: [EXPLORER], silent: [RADIANTCORE] };
  check("sameResolution: two agreed, one address", sameResolution(agreed(A), agreed(A)));
  check("sameResolution: agreed against single", !sameResolution(agreed(A), single));
  check("sameResolution: two agreed, different addresses", !sameResolution(agreed(A), agreed(B)));
  check("sameResolution: two notfound", sameResolution({ status: "notfound" }, { status: "notfound" }));
}

{
  const X = "a51f1f1699d69da555f759";
  const Y = "619b03f897a4430d320f5f";
  const long = "ab".repeat(32);
  const held = (owner: string) => REG(A, { owner });
  const agreedOwner = (r: NameResolution, owner: string | undefined) => r.status === "agreed" && r.owner === owner;
  check("owner: both report one holder", agreedOwner(await resolveWith(held(X), held(X)), X));
  check("owner: two holders are no holder", agreedOwner(await resolveWith(held(X), held(Y)), undefined));
  check("owner: one source without it is no holder", agreedOwner(await resolveWith(held(X), REG(A)), undefined));
  check("owner: upper case is no holder", agreedOwner(await resolveWith(held(X.toUpperCase()), held(X)), undefined));
  check("owner: 64 hex is no holder", agreedOwner(await resolveWith(held(long), held(long)), undefined));
  const r = await resolveWith(held(X), 502);
  check("owner: a single never carries it", r.status === "single" && !("owner" in r));
  const agreed = (owner: string): NameResolution =>
    ({ status: "agreed", address: A, owner, inGrace: false, answered: [EXPLORER, RADIANTCORE] });
  check("sameResolution ignores the holder", sameResolution(agreed(X), agreed(Y)));
}

// ------------------------------------------------------- lookup preference -

{
  const g = globalThis as unknown as { localStorage: unknown };
  const stub = (value: string | null) => {
    g.localStorage = { getItem: () => value };
  };
  stub(null);
  check("name lookups are on by default", loadNameLookups() === true);
  stub("0");
  check('name lookups are off when stored "0"', loadNameLookups() === false);
  stub("1");
  check('name lookups are on when stored "1"', loadNameLookups() === true);
  stub("garbage");
  check("name lookups are on for any other stored value", loadNameLookups() === true);
  g.localStorage = {
    getItem: () => {
      throw new Error("storage unavailable");
    },
  };
  check("name lookups are on when storage throws", loadNameLookups() === true);
}

// ------------------------------------------------------------ system prompt -

// The module keeps state: every prompt begun here is ended before the next block.
{
  check("no system prompt is open at first", !isSystemPromptOpen(0));
  const end = beginSystemPrompt(1_000);
  check("a prompt is open once begun", isSystemPromptOpen(1_000));
  check("still open just inside the limit", isSystemPromptOpen(60_999));
  check("not open just past the limit", !isSystemPromptOpen(61_001));
  end(5_000);
  check("ending it closes it", !isSystemPromptOpen(5_000));
  check("an answer in time is remembered", lastSystemPromptEnd() === 5_000);
  end(6_000);
  check("ending it twice is harmless", !isSystemPromptOpen(6_000) && lastSystemPromptEnd() === 5_000);
}

{
  const end = beginSystemPrompt(10_000);
  end(71_000);
  check("an answer after the limit does not count", lastSystemPromptEnd() === 5_000);
  check("and it still closes the prompt", !isSystemPromptOpen(71_000));
}

{
  const first = beginSystemPrompt(100_000);
  const second = beginSystemPrompt(100_500);
  first(101_000);
  check("two prompts: open while one is left", isSystemPromptOpen(101_000));
  second(102_000);
  check("two prompts: closed once both end", !isSystemPromptOpen(102_000));
  check("the last answer is remembered", lastSystemPromptEnd() === 102_000);
}

{
  check("no time is left with no prompt open", systemPromptRemainingMs(200_000) === 0);
  const first = beginSystemPrompt(200_000);
  check("a new prompt has the whole limit left", systemPromptRemainingMs(200_000) === 60_000);
  check("10 s are left at 50 s", systemPromptRemainingMs(250_000) === 10_000);
  check("none is left past the limit", systemPromptRemainingMs(260_001) === 0);
  check("a clock set back leaves none", systemPromptRemainingMs(199_000) === 0);
  const second = beginSystemPrompt(230_000);
  check("two prompts: what is left is the younger one's", systemPromptRemainingMs(250_000) === 40_000);
  // Ended after their limits, so the last answer stays 102_000.
  first(300_000);
  second(300_000);
  check("none is left once both end", systemPromptRemainingMs(250_000) === 0 && lastSystemPromptEnd() === 102_000);
}

// ------------------------------------------------------------------- end ---

console.log(failures === 0 ? "\nALL NAME CHECKS PASSED" : `\n${failures} check(s) FAILED`);
process.exit(failures === 0 ? 0 : 1);
