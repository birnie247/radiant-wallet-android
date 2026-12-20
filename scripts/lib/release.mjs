/**
 * Rules shared by release.mjs, bundle-release.mjs and publish-release.mjs.
 * Checked by scripts/lib/release.test.mjs (`npm run check:release`).
 */

// SHA-256 of the certificate every release must be signed with: the original
// key, which signed 1.0.13–1.2.0 and the 1.4.0 that is published now.
// docs/PUBLISHING.md ("Signing key") keeps the key history; change both together.
export const RELEASE_CERT_SHA256 =
  "226f0d84348ee46a80d5bb919fa3564e00222785071565584028d6206d725a7d";

// android/app/build.gradle computes the same number. A minor or patch over 99
// would collide with a later version (1.0.100 and 1.1.0 are both 10100).
export function versionCodeOf(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) throw new Error(`version ${version} is not major.minor.patch`);
  const [major, minor, patch] = match.slice(1).map(Number);
  if (minor > 99) throw new Error(`minor ${minor} is over 99, so the versionCode would collide`);
  if (patch > 99) throw new Error(`patch ${patch} is over 99, so the versionCode would collide`);
  return major * 10000 + minor * 100 + patch;
}

// Certificate SHA-256 digests, lowercase hex, from `apksigner verify --print-certs`
// or `keytool -printcert -jarfile`. Public-key digests are not certificates.
export function signerDigests(text) {
  const apk = [...text.matchAll(/^Signer (?:#\d+|\([^)]*\)) certificate SHA-256 digest: ([0-9a-f]{64})\s*$/gm)];
  const jar = [...text.matchAll(/^\s*SHA256: ((?:[0-9A-F]{2}:){31}[0-9A-F]{2})\s*$/gm)];
  return [...apk.map((m) => m[1]), ...jar.map((m) => m[1].replaceAll(":", "").toLowerCase())];
}

// Every signer must be the pinned certificate. A rotated APK that older Android
// versions verify with another key fails too: they would refuse the update.
export function checkSigner(text, expected = RELEASE_CERT_SHA256) {
  const digests = signerDigests(text);
  if (digests.length === 0) throw new Error("no signing certificate found");
  const other = digests.find((digest) => digest !== expected);
  if (other) {
    throw new Error(
      `signed with certificate ${other}, expected ${expected} (see docs/PUBLISHING.md, "Signing key")`,
    );
  }
  return expected;
}

// A published asset is never replaced: people may have installed it already,
// and the 1.4.0 assets were once swapped for a build with another key. Identical
// bytes are skipped, so a publish that failed half-way can be re-run.
export function assetPlan(published, local) {
  if (!published) return "upload";
  if (published.digest === `sha256:${local.sha256}`) return "skip";
  throw new Error(
    `${local.name} is already published with other bytes (${published.digest ?? "no digest"}). ` +
      "A rebuild needs a new version; never replace a published file.",
  );
}

// The record release.mjs and bundle-release.mjs write next to each artifact.
export function checkBuildRecord(record, sha256) {
  if (!record) throw new Error("no build record: build it with `npm run release` or `npm run bundle`");
  if (record.sha256 !== sha256) {
    throw new Error("the file changed since it was built; rebuild it rather than publish it");
  }
  return record.commit;
}
