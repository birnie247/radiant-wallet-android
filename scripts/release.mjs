#!/usr/bin/env node
/**
 * One-command release build.
 *
 *   npm run release            # uses package.json version
 *   npm version patch && npm run release
 *
 * Steps: web build → the checks CI runs → cap sync → then, for each of the two
 * APKs (ARM and Intel, apkArtifacts in scripts/lib/release.mjs): signed release
 * APK → copy to dist-android/ with the version and ABI group in the filename →
 * verify the signature with apksigner and require the pinned certificate → require
 * native code for exactly its two ABIs → write <apk>.json, the build record
 * publish-release.mjs needs (commit and SHA-256).
 *
 * It refuses to start with uncommitted changes, so the record's commit is what was
 * built. With `lineage=` in keystore.properties each APK is re-signed with that
 * key-rotation lineage (docs/PUBLISHING.md, "Signing key").
 *
 * The version lives ONLY in package.json; android/app/build.gradle derives
 * versionName from it and computes versionCode as major*10000+minor*100+patch,
 * so every release automatically has a higher versionCode than the last.
 *
 * Requirements: a keystore configured in android/keystore.properties (see
 * README). Without it Gradle produces an unsigned APK and this script fails.
 * Also android/app/google-services.json, from the Firebase project (not committed).
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { apkArtifacts, checkAbis, checkPushSettings, checkSigner, nativeAbis, versionCodeOf } from "./lib/release.mjs";

const ROOT = process.cwd();
const pkg = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8"));
const version = pkg.version;
let versionCode;
try {
  versionCode = versionCodeOf(version);
} catch (e) {
  fail(e.message);
}

const JAVA_HOME = process.env.JAVA_HOME ?? "C:/Android/jdk21";
const ANDROID_HOME = process.env.ANDROID_HOME ?? "C:/Android/Sdk";

function fail(msg) {
  console.error(`\n✗ ${msg}`);
  process.exit(1);
}

if (!existsSync(path.join(JAVA_HOME, "bin", "java.exe")) &&
    !existsSync(path.join(JAVA_HOME, "bin", "java"))) {
  fail(`JDK not found at ${JAVA_HOME}. Set JAVA_HOME to a JDK 21 install.`);
}
if (!existsSync(ANDROID_HOME)) {
  fail(`Android SDK not found at ${ANDROID_HOME}. Set ANDROID_HOME.`);
}
if (!existsSync(path.join(ROOT, "android", "keystore.properties"))) {
  fail(
    "android/keystore.properties is missing, so the APK would be unsigned.\n" +
      "  Create a keystore first — see README 'Producing a real release build'.",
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
for (const { file } of apkArtifacts(version)) {
  rmSync(path.join(ROOT, "dist-android", `${file}.json`), { force: true });
}

// npm sets this for `npm run release`; it lets the checks run without a shell.
const npmCli = process.env.npm_execpath;
if (!npmCli) fail("run this as `npm run release`, which runs the checks first.");

const env = { ...process.env, JAVA_HOME, ANDROID_HOME };

function run(label, cmd, args, cwd = ROOT, extraEnv = {}) {
  console.log(`\n▸ ${label}`);
  try {
    execFileSync(cmd, args, { cwd, env: { ...env, ...extraEnv }, stdio: "inherit" });
  } catch (e) {
    console.error(`  ${e.message}`);
    fail(`${label} failed`);
  }
}

// keystore.properties holds simple key=value lines; Gradle reads the same file.
function readProperties(file) {
  const props = {};
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = /^\s*([^#!\s][^=]*?)\s*=\s*(.*)$/.exec(line);
    if (match) props[match[1]] = match[2];
  }
  return props;
}

console.log(`Lumen RXD Wallet ${version}  (versionCode ${versionCode}, commit ${commit.slice(0, 7)})`);

run("building web assets", process.execPath, ["node_modules/vite/bin/vite.js", "build"]);
for (const check of ["typecheck", "check:browser", "check:glyphs", "check:smoke", "check:flows", "check:release"]) {
  run(`npm run ${check}`, process.execPath, [npmCli, "run", check]);
}
run("syncing Capacitor", process.execPath, [
  "node_modules/@capacitor/cli/bin/capacitor",
  "sync",
  "android",
]);

// Run Gradle through its wrapper JAR using the JDK's java binary. This avoids
// gradlew.bat/gradlew entirely, so there is no shell and no quoting hazard
// (the project path contains a space).
const javaBin = path.join(
  JAVA_HOME,
  "bin",
  process.platform === "win32" ? "java.exe" : "java",
);
const wrapperJar = path.join(ROOT, "android", "gradle", "wrapper", "gradle-wrapper.jar");
if (!existsSync(wrapperJar)) fail(`Gradle wrapper jar not found at ${wrapperJar}`);

// apksigner is a .bat/.sh wrapper; run its JAR through java directly so there is
// no shell and no quoting hazard.
const buildToolsRoot = path.join(ANDROID_HOME, "build-tools");
let apksignerJar;
if (existsSync(buildToolsRoot)) {
  for (const dir of readdirSync(buildToolsRoot).sort().reverse()) {
    const candidate = path.join(buildToolsRoot, dir, "lib", "apksigner.jar");
    if (existsSync(candidate)) {
      apksignerJar = candidate;
      break;
    }
  }
}

if (!apksignerJar) fail("apksigner.jar not found under the SDK's build-tools: the signature must be checked");

// The JDK's jar lists an APK's files, for the ABI check.
const jarBin = path.join(JAVA_HOME, "bin", process.platform === "win32" ? "jar.exe" : "jar");

const outDir = path.join(ROOT, "dist-android");
mkdirSync(outDir, { recursive: true });
const keystore = readProperties(path.join(ROOT, "android", "keystore.properties"));
const built = path.join(ROOT, "android/app/build/outputs/apk/release/app-release.apk");
const outs = [];

// Gradle writes both groups to the same app-release.apk, so each APK is finished
// before the next build starts.
for (const { abiGroup, abis, file } of apkArtifacts(version)) {
  // A build that writes nothing must not leave the other group's APK behind.
  rmSync(built, { force: true });
  rmSync(`${built}.idsig`, { force: true });

  run(
    `assembling signed release APK (${abiGroup})`,
    javaBin,
    [
      "-classpath",
      wrapperJar,
      "org.gradle.wrapper.GradleWrapperMain",
      "assembleRelease",
      `-PabiGroup=${abiGroup}`,
    ],
    path.join(ROOT, "android"),
  );

  if (!existsSync(built)) {
    fail(`${file}: no app-release.apk was produced (Gradle may have emitted app-release-unsigned.apk).`);
  }

  const out = path.join(outDir, file);
  if (keystore.lineage) {
    // v3 only, rotating from Android 9 (API 28, the minSdk). apksigner's default
    // rotates from Android 13 and leaves 9 to 12 on the old key; v1 and v2 would
    // need the old key itself. Writes a fresh .idsig (v4) next to the APK.
    run(
      `re-signing ${file} with the key-rotation lineage`,
      javaBin,
      [
        "-jar", apksignerJar, "sign",
        "--ks", path.resolve(ROOT, "android", keystore.storeFile),
        "--ks-key-alias", keystore.keyAlias,
        "--ks-pass", "env:LUMEN_STORE_PASSWORD",
        "--key-pass", "env:LUMEN_KEY_PASSWORD",
        "--lineage", path.resolve(ROOT, "android", keystore.lineage),
        "--rotation-min-sdk-version", "28",
        "--v1-signing-enabled", "false",
        "--v2-signing-enabled", "false",
        "--v3-signing-enabled", "true",
        "--v4-signing-enabled", "true",
        "--out", out,
        built,
      ],
      ROOT,
      { LUMEN_STORE_PASSWORD: keystore.storePassword, LUMEN_KEY_PASSWORD: keystore.keyPassword },
    );
  } else {
    copyFileSync(built, out);
    const idsig = `${built}.idsig`;
    if (existsSync(idsig)) copyFileSync(idsig, `${out}.idsig`);
  }

  // Verify the signature rather than trusting the build log.
  console.log(`\n▸ verifying ${file}`);
  let report;
  try {
    report = execFileSync(
      javaBin,
      ["-jar", apksignerJar, "verify", "--print-certs", "--verbose", out],
      { env, encoding: "utf8" },
    );
  } catch (e) {
    console.error(String(e.stdout ?? "").trim());
    fail(`${file}: signature verification failed — do not install this APK`);
  }
  const schemes = report
    .split(/\r?\n/)
    .filter((l) => l.includes("true") && /Verified using v[\d.]+ scheme/.test(l))
    .map((l) => (l.match(/Verified using (v[\d.]+) scheme/) ?? [, "?"])[1]);
  const dn = (report.match(/certificate DN: (.+)/) ?? [, "unknown"])[1].trim();
  console.log(`  signed by : ${dn}`);
  console.log(`  schemes   : ${schemes.join(", ") || "unknown"}`);
  if (schemes.length === 0) fail(`${file}: APK appears unsigned`);
  try {
    console.log(`  cert      : ${checkSigner(report)} (pinned)`);
  } catch (e) {
    fail(`${file}: ${e.message} — do not publish this APK`);
  }

  // The guard against an "arm" file that is really Intel, or universal.
  let listing;
  try {
    listing = execFileSync(jarBin, ["tf", out], { env, encoding: "utf8" });
  } catch (e) {
    fail(`${file}: jar could not list the APK: ${e.message}`);
  }
  try {
    checkAbis(nativeAbis(listing), abis);
  } catch (e) {
    fail(`${file}: ${e.message} — do not publish this APK`);
  }
  console.log(`  ABIs      : ${abis.join(", ")}`);

  const sha256 = createHash("sha256").update(readFileSync(out)).digest("hex");
  writeFileSync(`${out}.json`, `${JSON.stringify({ version, versionCode, commit, sha256 }, null, 2)}\n`);

  const sizeMb = (readFileSync(out).length / (1024 * 1024)).toFixed(2);
  console.log(`\n✓ ${path.relative(ROOT, out)}  (${sizeMb} MB, versionCode ${versionCode})`);
  outs.push(out);
}

console.log(`\nInstall (the ARM APK on a phone, the Intel one on an Intel or AMD device or emulator):`);
for (const out of outs) {
  console.log(
    `  ${path.join(ANDROID_HOME, "platform-tools", "adb.exe")} install -r "${out}"`,
  );
}
console.log(
  `  Same package id as the previous release → updates in place, wallet survives.`,
);
console.log(
  `  A release that changes applicationId needs an uninstall of the old app first.`,
);
