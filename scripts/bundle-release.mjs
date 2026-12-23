#!/usr/bin/env node
/**
 * Build the Google Play upload artifact.
 *
 *   npm run bundle            # uses package.json version
 *   npm run bundle -- --skip-web   # reuse an existing dist/ (CI, repeated runs)
 *
 * Steps: web build → the checks CI runs → cap sync → `bundleRelease` → copy the
 * AAB to dist-android/lumen-rxd-wallet-<version>.aab → require the pinned signing
 * certificate (scripts/lib/release.mjs) → require native code for all four ABIs
 * (Play gives each device only its own) → write <aab>.json, the build record
 * publish-release.mjs needs. Like `npm run release`, it refuses to start with
 * uncommitted changes.
 *
 * Play wants an **AAB**, not an APK: Google re-signs it with the app-signing key
 * it holds (Play App Signing), and the key in android/keystore.properties is only
 * the *upload* key. The AAB is still signed locally, because Play rejects an
 * unsigned upload.
 *
 * Requirements: a keystore configured in android/keystore.properties (see
 * docs/PUBLISHING.md). Without one Gradle emits an unsigned bundle.
 * Also android/app/google-services.json, from the Firebase project (not committed).
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { apkArtifacts, checkAbis, checkPushSettings, checkSigner, nativeAbis, versionCodeOf } from "./lib/release.mjs";

const ROOT = process.cwd();
const pkg = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8"));
const version = pkg.version;

const JAVA_HOME = process.env.JAVA_HOME ?? "C:/Android/jdk21";
const ANDROID_HOME = process.env.ANDROID_HOME ?? "C:/Android/Sdk";

const fail = (msg) => {
  console.error(`\n✗ ${msg}`);
  process.exit(1);
};

let versionCode;
try {
  versionCode = versionCodeOf(version);
} catch (e) {
  fail(e.message);
}

const javaBin = path.join(
  JAVA_HOME,
  "bin",
  process.platform === "win32" ? "java.exe" : "java",
);
if (!existsSync(javaBin)) {
  fail(`JDK not found at ${JAVA_HOME}. Set JAVA_HOME to a JDK 21 install.`);
}
if (!existsSync(ANDROID_HOME)) fail(`Android SDK not found at ${ANDROID_HOME}.`);
if (!existsSync(path.join(ROOT, "android", "keystore.properties"))) {
  fail(
    "android/keystore.properties is missing, so the bundle would be unsigned.\n" +
      "  Play rejects an unsigned AAB — see docs/PUBLISHING.md.",
  );
}
const pushSettings = checkPushSettings(existsSync(path.join(ROOT, "android", "app", "google-services.json")));
if (pushSettings) fail(pushSettings);

const git = (...args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).trim();
// Content, not `git status`: cap sync rewrites two Gradle files with other line
// endings, which status reports and .gitattributes normalises away.
if (git("diff", "--name-only", "HEAD")) {
  fail("commit or stash your changes first: the build record names the commit that was built.");
}
const commit = git("rev-parse", "HEAD");

// A run that fails must not leave an earlier build record that still matches:
// a reproducible build gives the same bytes. Only a finished run writes one.
rmSync(path.join(ROOT, "dist-android", `lumen-rxd-wallet-${version}.aab.json`), { force: true });

// npm sets this for `npm run bundle`; it lets the checks run without a shell.
const npmCli = process.env.npm_execpath;
if (!npmCli) fail("run this as `npm run bundle`, which runs the checks first.");

const env = { ...process.env, JAVA_HOME, ANDROID_HOME };

function run(label, cmd, args, cwd = ROOT) {
  console.log(`\n▸ ${label}`);
  try {
    execFileSync(cmd, args, { cwd, env, stdio: "inherit" });
  } catch (e) {
    console.error(`  ${e.message}`);
    fail(`${label} failed`);
  }
}

console.log(`Lumen RXD Wallet ${version}  (versionCode ${versionCode})`);
const gradle = readFileSync(path.join(ROOT, "android", "app", "build.gradle"), "utf8");
const appId = (gradle.match(/applicationId\s+"([^"]+)"/) ?? [, "?"])[1];
console.log(`package ${appId}  ← this must match the app in Play Console`);

if (!process.argv.includes("--skip-web")) {
  run("building web assets", process.execPath, ["node_modules/vite/bin/vite.js", "build"]);
  run("syncing Capacitor", process.execPath, [
    "node_modules/@capacitor/cli/bin/capacitor",
    "sync",
    "android",
  ]);
}
for (const check of ["typecheck", "check:browser", "check:glyphs", "check:smoke", "check:flows", "check:release"]) {
  run(`npm run ${check}`, process.execPath, [npmCli, "run", check]);
}

// Run Gradle through its wrapper JAR with the JDK's java binary: no shell, so no
// quoting hazard on a path with spaces.
const wrapperJar = path.join(ROOT, "android", "gradle", "wrapper", "gradle-wrapper.jar");
if (!existsSync(wrapperJar)) fail(`Gradle wrapper jar not found at ${wrapperJar}`);

run(
  "assembling signed release bundle",
  javaBin,
  [
    "-classpath",
    wrapperJar,
    "org.gradle.wrapper.GradleWrapperMain",
    "bundleRelease",
  ],
  path.join(ROOT, "android"),
);

const built = path.join(ROOT, "android/app/build/outputs/bundle/release/app-release.aab");
if (!existsSync(built)) fail("no app-release.aab was produced");

const outDir = path.join(ROOT, "dist-android");
mkdirSync(outDir, { recursive: true });
const out = path.join(outDir, `lumen-rxd-wallet-${version}.aab`);
copyFileSync(built, out);

// An AAB is jar-signed, so keytool reads its certificate.
const keytoolBin = path.join(JAVA_HOME, "bin", process.platform === "win32" ? "keytool.exe" : "keytool");
let certs;
try {
  certs = execFileSync(keytoolBin, ["-printcert", "-jarfile", out], { env, encoding: "utf8" });
} catch (e) {
  fail(`keytool could not read the bundle's certificate: ${e.message}`);
}
try {
  console.log(`\ncert ${checkSigner(certs)} (pinned)`);
} catch (e) {
  fail(`${e.message} — do not upload this bundle`);
}

// Unlike the two APKs, the bundle carries every ABI: Play splits it per device.
const jarBin = path.join(JAVA_HOME, "bin", process.platform === "win32" ? "jar.exe" : "jar");
let listing;
try {
  listing = execFileSync(jarBin, ["tf", out], { env, encoding: "utf8" });
} catch (e) {
  fail(`jar could not list the bundle: ${e.message}`);
}
try {
  checkAbis(nativeAbis(listing), apkArtifacts(version).flatMap(({ abis }) => abis));
} catch (e) {
  fail(`${e.message} — do not upload this bundle`);
}

const sha256 = createHash("sha256").update(readFileSync(out)).digest("hex");
writeFileSync(`${out}.json`, `${JSON.stringify({ version, versionCode, commit, sha256 }, null, 2)}\n`);

const mb = (statSync(out).size / (1024 * 1024)).toFixed(2);
console.log(`\n✓ ${path.relative(ROOT, out)}  (${mb} MB, versionCode ${versionCode})`);
console.log("\nUpload this file to Play Console → Test and release → Internal testing.");
console.log("Play re-signs it; the local key is only the upload key.");
