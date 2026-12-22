#!/usr/bin/env node
/**
 * Publish the two signed APKs as GitHub Release assets, so they can be downloaded
 * and installed directly without cloning the repo.
 *
 *   npm run release           # build + sign → dist-android/lumen-rxd-wallet-<v>-arm.apk
 *                             #              and lumen-rxd-wallet-<v>-intel.apk
 *   npm run publish:release   # create the release and upload both APKs
 *
 * Needs a token with `repo` scope in GITHUB_TOKEN. The tag is `v<version>` from
 * package.json, and the asset name matches the local file so links stay stable.
 *
 * Release notes come from docs/release-notes-<version>.md when present,
 * otherwise a body is generated with the size and SHA-256 of the exact bytes
 * being uploaded — those numbers must never be typed by hand.
 *
 * Each file must match the build record written next to it (<file>.json), and
 * the tag is made at the commit it names: push that commit first. A published
 * file is never replaced; a rebuild needs a new version.
 */
import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { join, basename } from "node:path";
import { apkArtifacts, assetPlan, checkApks, checkBuildRecord } from "./lib/release.mjs";

const API = "https://api.github.com";

const die = (msg) => {
  console.error(`✗ ${msg}`);
  process.exit(1);
};

const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
if (!token) die("GITHUB_TOKEN is not set (needs `repo` scope)");

const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const tag = `v${version}`;
// Both APKs or neither: each is the only download for some devices.
try {
  checkApks(version, (file) => existsSync(join("dist-android", file)));
} catch (e) {
  die(e.message);
}
const apks = apkArtifacts(version).map(({ file }) => join("dist-android", file));

const repoSlug = (() => {
  const remote = execFileSync("git", ["remote", "get-url", "origin"], { encoding: "utf8" }).trim();
  const m = remote.match(/github\.com[:/]([^/]+)\/(.+?)(?:\.git)?$/);
  if (!m) die(`cannot parse a GitHub repo from origin: ${remote}`);
  return `${m[1]}/${m[2]}`;
})();

// The APKs are the human install path; the AAB is what Play Console wants. All are
// signed with the local upload key, so ship the AAB too when it was built.
const artifacts = [...apks, join("dist-android", `lumen-rxd-wallet-${version}.aab`)]
  .filter((file) => existsSync(file))
  .map((file) => {
    const data = readFileSync(file);
    return {
      bytes: data,
      size: data.length,
      sha256: createHash("sha256").update(data).digest("hex"),
      name: basename(file),
      record: existsSync(`${file}.json`) ? JSON.parse(readFileSync(`${file}.json`, "utf8")) : undefined,
      contentType: file.endsWith(".apk")
        ? "application/vnd.android.package-archive"
        : "application/octet-stream",
    };
  });
const [arm, intel] = artifacts;

// Every file must be exactly what was built, and all from one commit.
const commits = new Set();
for (const a of artifacts) {
  try {
    commits.add(checkBuildRecord(a.record, a.sha256));
  } catch (e) {
    die(`${a.name}: ${e.message}`);
  }
}
if (commits.size !== 1) die(`the files were built from different commits: ${[...commits].join(", ")}`);
const [commit] = commits;

console.log(`repo   ${repoSlug}`);
console.log(`tag    ${tag} at ${commit}`);
for (const a of artifacts) {
  console.log(`asset  ${a.name}  ${a.size} bytes`);
  console.log(`sha256 ${a.sha256}`);
}

async function api(path, init = {}) {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "rxd-wallet-release",
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  return { res, text, json: text ? JSON.parse(text) : null };
}

function buildBody() {
  const notesFile = join("docs", `release-notes-${version}.md`);
  if (existsSync(notesFile)) {
    console.log(`notes  ${notesFile}`);
    const notes = readFileSync(notesFile, "utf8");
    // Notes are used verbatim, so a hash typed by hand can drift from the bytes
    // being uploaded. Warn rather than fail: the notes may legitimately quote the
    // AAB's hash instead.
    for (const a of [arm, intel]) {
      if (!notes.includes(a.sha256)) {
        console.warn(`  ! ${notesFile} does not mention ${a.name}'s SHA-256 — check that table`);
      }
    }
    return notes;
  }
  return [
    `Signed APKs for Lumen RXD Wallet ${version}, ready to sideload.`,
    "",
    "## Install",
    "",
    `There are two APKs. Almost every phone wants \`${arm.name}\`. \`${intel.name}\``,
    "is for Chromebooks and other devices with an Intel or AMD processor, and for emulators.",
    "",
    "Download the one for your device, tap it, and allow \"install unknown apps\" for",
    "whichever app opens it. Requires Android 9+ (minSdk 28).",
    "",
    "```bash",
    `adb install -r ${arm.name}`,
    "```",
    "",
    "Updating over an existing install keeps your wallet, because the signing key is",
    "unchanged. A different key would force an uninstall, which erases the local vault.",
    "",
    "## Verify",
    "",
    "| File | Size | SHA-256 |",
    "| --- | --- | --- |",
    ...[arm, intel].map((a) => `| \`${a.name}\` | ${a.size.toLocaleString("en-US")} bytes | \`${a.sha256}\` |`),
    "",
    "```bash",
    `sha256sum ${arm.name} ${intel.name}`,
    "```",
    "",
    "## Before you trust it",
    "",
    "This is unaudited software handling real money. Transactions in the history are",
    "checked against block headers and merkle proofs, but the balance is what the",
    "ElectrumX server reports and is not proven. The",
    "[README](https://github.com/" + repoSlug + "#readme) documents exactly what is and",
    "is not verified.",
  ].join("\n");
}

// A tag that already exists must point at the commit these files were built from.
{
  const ref = await api(`/repos/${repoSlug}/git/ref/tags/${tag}`);
  if (ref.res.ok) {
    let { type, sha } = ref.json.object;
    if (type === "tag") {
      const annotated = await api(`/repos/${repoSlug}/git/tags/${sha}`);
      if (!annotated.res.ok) die(`tag lookup failed ${annotated.res.status}: ${annotated.text.slice(0, 400)}`);
      sha = annotated.json.object.sha;
    }
    if (sha !== commit) die(`${tag} points at ${sha}, but these files were built from ${commit}`);
  } else if (ref.res.status !== 404) {
    die(`tag lookup failed ${ref.res.status}: ${ref.text.slice(0, 400)}`);
  }
}

// Create the release, or reuse the existing one so re-running after a failed
// upload does not fail with a 422.
let release;
{
  const existing = await api(`/repos/${repoSlug}/releases/tags/${tag}`);
  if (existing.res.ok) {
    release = existing.json;
    console.log(`release exists (id ${release.id}) — reusing`);
  } else if (existing.res.status === 404) {
    const created = await api(`/repos/${repoSlug}/releases`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tag_name: tag,
        target_commitish: commit,
        name: `Lumen RXD Wallet ${version}`,
        body: buildBody(),
        draft: false,
        prerelease: false,
      }),
    });
    if (!created.res.ok) {
      die(`create failed ${created.res.status} (is ${commit} pushed?): ${created.text.slice(0, 400)}`);
    }
    release = created.json;
    console.log(`release created (id ${release.id})`);
  } else {
    die(`lookup failed ${existing.res.status}: ${existing.text.slice(0, 400)}`);
  }
}

for (const artifact of artifacts) {
  // Identical bytes are skipped; other bytes under a published name stop here.
  const already = (release.assets ?? []).find((a) => a.name === artifact.name);
  let plan;
  try {
    plan = assetPlan(already, artifact);
  } catch (e) {
    die(e.message);
  }
  if (plan === "skip") {
    console.log(`${artifact.name} already attached, identical — nothing to do`);
    continue;
  }
  const up = await fetch(
    `https://uploads.github.com/repos/${repoSlug}/releases/${release.id}/assets?name=${encodeURIComponent(artifact.name)}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "rxd-wallet-release",
        "Content-Type": artifact.contentType,
        "Content-Length": String(artifact.size),
      },
      body: artifact.bytes,
    },
  );
  const text = await up.text();
  if (!up.ok) die(`upload of ${artifact.name} failed ${up.status}: ${text.slice(0, 400)}`);
  const asset = JSON.parse(text);
  if (asset.size !== artifact.size) {
    die(`uploaded ${artifact.name} is ${asset.size} bytes, local file is ${artifact.size}`);
  }
  console.log(`${artifact.name} uploaded (id ${asset.id}, ${asset.size} bytes)`);
}

console.log(`\n✓ ${release.html_url}`);
for (const artifact of artifacts) {
  console.log(
    `  download: https://github.com/${repoSlug}/releases/download/${tag}/${artifact.name}`,
  );
}
