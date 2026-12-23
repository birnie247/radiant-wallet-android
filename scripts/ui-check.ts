/**
 * Offline unit checks for the look: the contrast of the colours in both themes,
 * and that every icon has a drawing.
 *
 * Built with vite.ui-check.config.ts and run on node, the same way as
 * scripts/push-check.ts.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import css from "../src/styles.css?raw";
import { Icon, ICONS, type IconName } from "../src/components/Icon";

let failures = 0;
function check(label: string, ok: boolean, detail = "") {
  console.log(`${ok ? "  OK  " : "  FAIL"} ${label}${detail ? "  " + detail : ""}`);
  if (!ok) failures++;
}

// ------------------------------------------------------------- contrast ---

/** The custom properties set by the first `:root` block found in `source`. */
function properties(source: string): Map<string, string> {
  const start = source.indexOf(":root {");
  const block = source.slice(start, source.indexOf("}", start)).replace(/\/\*[\s\S]*?\*\//g, "");
  return new Map([...block.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]));
}

const dark = properties(css);
// The light theme sets only what differs from the dark one.
const light = new Map([...dark, ...properties(css.slice(css.indexOf("@media (prefers-color-scheme: light)")))]);

/** WCAG 2 relative luminance of a #rrggbb colour. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function expectContrast(text: string, ground: string, least: number) {
  for (const [theme, colours] of [["dark", dark], ["light", light]] as const) {
    const label = `${theme}: ${text} on ${ground} is at least ${least}:1`;
    const pair = [text, ground].map((name) => colours.get(name));
    const bad = [text, ground].find((_, i) => !/^#[0-9a-f]{6}$/i.test(pair[i] ?? ""));
    if (bad) {
      check(label, false, `${bad} is ${colours.get(bad) ?? "not defined"}, expected #rrggbb`);
      continue;
    }
    const [a, b] = pair.map((hex) => luminance(hex!));
    const ratio = (Math.max(a!, b!) + 0.05) / (Math.min(a!, b!) + 0.05);
    check(label, ratio >= least, `${ratio.toFixed(2)}:1`);
  }
}

expectContrast("--text", "--bg", 4.5);
expectContrast("--text-body", "--bg", 4.5);
expectContrast("--text-dim", "--bg", 4.5);
expectContrast("--text-faint", "--bg", 4.5);
expectContrast("--money", "--bg", 4.5);
expectContrast("--link", "--bg", 4.5);
expectContrast("--accent-ink", "--accent", 4.5); // the text on a primary button
expectContrast("--accent-ink", "--accent-dark", 4.5); // the same button, pressed
expectContrast("--text", "--bg-elev", 4.5);
expectContrast("--text-body", "--bg-elev", 4.5);
expectContrast("--text-dim", "--bg-elev", 4.5);
expectContrast("--text-faint", "--bg-elev", 4.5);
expectContrast("--money", "--bg-elev", 4.5);
expectContrast("--link", "--bg-elev", 4.5);
expectContrast("--warn", "--bg", 3);

// The line of light has no text on it, so its colours only have to be there.
for (const name of ["--beam-a", "--beam-b", "--beam-off", "--warn-line"]) {
  check(`${name} is set in both themes`, dark.has(name) && light.get(name) !== dark.get(name));
}

// ---------------------------------------------------------------- icons ---

const NAMES =
  "home tokens scan activity settings send receive self back close next check shield warning info external copy " +
  "share paste eye eye-off expand collapse wallet network lock display bell name fingerprint torch";
check("the icons are the ones the design names", Object.keys(ICONS).sort().join(" ") === NAMES.split(" ").sort().join(" "));

for (const name of Object.keys(ICONS) as IconName[]) {
  const svg = renderToStaticMarkup(createElement(Icon, { name }));
  check(`${name} has a drawing`, /<path d="M[^"]+"|<path d="m[^"]+"|<circle [^>]*r="[\d.]+"|<rect /.test(svg));
}

const plain = renderToStaticMarkup(createElement(Icon, { name: "home" }));
check("an icon without a label is hidden from screen readers", plain.includes('aria-hidden="true"') && !plain.includes("role="));
check("an icon is 24 px unless told otherwise", plain.includes('width="24"') && plain.includes('height="24"'));
const labelled = renderToStaticMarkup(createElement(Icon, { name: "home", size: 16, label: "Home" }));
check(
  "an icon with a label is an image with that name",
  labelled.includes('role="img"') && labelled.includes('aria-label="Home"') && !labelled.includes("aria-hidden"),
);
check("and takes the size it is given", labelled.includes('width="16"') && labelled.includes('height="16"'));

// ------------------------------------------------------------------- end ---

console.log(failures === 0 ? "\nALL UI CHECKS PASSED" : `\n${failures} check(s) FAILED`);
process.exit(failures === 0 ? 0 : 1);
