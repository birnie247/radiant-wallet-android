/**
 * Offline unit checks for the 1.6 scan-and-pay-a-name work.
 *
 * Built with vite.names-check.config.ts and run on node, the same way as
 * scripts/glyph-helper-check.ts. Each task appends its own section below;
 * the final "ALL NAME CHECKS PASSED" line and the exit code stay at the end.
 */
import { parseRecipient, type Recipient } from "../src/lib/recipient";
import { checkAddress } from "../src/lib/wallet";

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

// ------------------------------------------------------------------- end ---

console.log(failures === 0 ? "\nALL NAME CHECKS PASSED" : `\n${failures} check(s) FAILED`);
process.exit(failures === 0 ? 0 : 1);
