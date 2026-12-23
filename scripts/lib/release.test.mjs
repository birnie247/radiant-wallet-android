// Checks for the release helpers: `npm run check:release`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  RELEASE_CERT_SHA256,
  apkArtifacts,
  assetPlan,
  checkAbis,
  checkApks,
  checkBuildRecord,
  checkPushSettings,
  checkSigner,
  nativeAbis,
  signerDigests,
  versionCodeOf,
} from "./release.mjs";

// Real tool output, captured with two throwaway keys.
const A = "a591ff7854494be9aed9ec0bd1c58b0d61fb41cb719291a41649972f2ce236f6";
const B = "2f1b6637282837654b21535ee66387fc2cb4b5b1b5c0cff4658b83a0456a1559";

// `apksigner verify --print-certs --verbose`, signed with A.
const SIGNED_A = `Verifies
Verified using v3 scheme (APK Signature Scheme v3): true
Number of signers: 1
Signer #1 certificate DN: CN=Throwaway a, O=Test, C=CA
Signer #1 certificate SHA-256 digest: ${A}
Signer #1 certificate SHA-1 digest: b0671e25f9aeb19bf7ccc43cf222e5409587f0bf
Signer #1 public key SHA-256 digest: 37c8cec0832de0d61caf903fe0795b6beb52db22969fed9046c5e95d081f914b
`;

// Rotated A -> B with apksigner's default, which applies only from Android 13:
// Android 9 to 12 still see A.
const ROTATED_FROM_33 = `Verifies
Verified using v3 scheme (APK Signature Scheme v3): true
Verified using v3.1 scheme (APK Signature Scheme v3.1): true
Number of signers: 1
Signer (minSdkVersion=33, maxSdkVersion=2147483647) certificate DN: CN=Throwaway b, O=Test, C=CA
Signer (minSdkVersion=33, maxSdkVersion=2147483647) certificate SHA-256 digest: ${B}
Signer (minSdkVersion=33, maxSdkVersion=2147483647) public key SHA-256 digest: abfc693efddba4bd6bacd8c00c6ee271e93380d71a6c653ef44b84e9d973a08e
Signer (minSdkVersion=24, maxSdkVersion=32) certificate DN: CN=Throwaway a, O=Test, C=CA
Signer (minSdkVersion=24, maxSdkVersion=32) certificate SHA-256 digest: ${A}
Signer (minSdkVersion=24, maxSdkVersion=32) public key SHA-256 digest: 37c8cec0832de0d61caf903fe0795b6beb52db22969fed9046c5e95d081f914b
`;

// Rotated A -> B with --rotation-min-sdk-version 28: every version sees B.
const ROTATED_FROM_28 = `Verifies
Verified using v3 scheme (APK Signature Scheme v3): true
Number of signers: 1
Signer #1 certificate DN: CN=Throwaway b, O=Test, C=CA
Signer #1 certificate SHA-256 digest: ${B}
Signer #1 public key SHA-256 digest: abfc693efddba4bd6bacd8c00c6ee271e93380d71a6c653ef44b84e9d973a08e
`;

// `keytool -printcert -jarfile` on a bundle signed with A, and on an unsigned one.
const BUNDLE_A = `Signer #1:

Certificate #1:
Owner: CN=Throwaway a, O=Test, C=CA
Certificate fingerprints:
\t SHA1: B0:67:1E:25:F9:AE:B1:9B:F7:CC:C4:3C:F2:22:E5:40:95:87:F0:BF
\t SHA256: A5:91:FF:78:54:49:4B:E9:AE:D9:EC:0B:D1:C5:8B:0D:61:FB:41:CB:71:92:91:A4:16:49:97:2F:2C:E2:36:F6
Signature algorithm name: SHA384withRSA
`;
const UNSIGNED = "Not a signed jar file\n";

test("versionCode is major*10000 + minor*100 + patch", () => {
  assert.equal(versionCodeOf("1.4.0"), 10400);
  assert.equal(versionCodeOf("2.0.13"), 20013);
  assert.equal(versionCodeOf("1.99.99"), 19999);
});

test("a version whose versionCode would collide is refused", () => {
  // 1.0.100 and 1.1.0 would both be 10100.
  assert.throws(() => versionCodeOf("1.0.100"), /patch/);
  assert.throws(() => versionCodeOf("1.100.0"), /minor/);
  assert.throws(() => versionCodeOf("1.4"), /major\.minor\.patch/);
  assert.throws(() => versionCodeOf("1.4.0-beta.1"), /major\.minor\.patch/);
});

test("signer digests are read from apksigner and keytool output", () => {
  assert.deepEqual(signerDigests(SIGNED_A), [A]);
  assert.deepEqual(signerDigests(ROTATED_FROM_33), [B, A]);
  assert.deepEqual(signerDigests(ROTATED_FROM_28), [B]);
  assert.deepEqual(signerDigests(BUNDLE_A), [A]);
  assert.deepEqual(signerDigests(UNSIGNED), []);
});

test("only the pinned certificate passes", () => {
  assert.equal(checkSigner(SIGNED_A, A), A);
  assert.equal(checkSigner(BUNDLE_A, A), A);
  assert.equal(checkSigner(ROTATED_FROM_28, B), B);
  assert.throws(() => checkSigner(SIGNED_A, B), new RegExp(A));
  assert.throws(() => checkSigner(UNSIGNED, A), /no signing certificate/);
});

test("a rotation that leaves Android 9 to 12 on the old key fails", () => {
  assert.throws(() => checkSigner(ROTATED_FROM_33, B), new RegExp(A));
});

test("the pin is the key that signed 1.4.0, and the signing guide names it", () => {
  assert.equal(
    RELEASE_CERT_SHA256,
    "226f0d84348ee46a80d5bb919fa3564e00222785071565584028d6206d725a7d",
  );
  const guide = readFileSync(new URL("../../docs/PUBLISHING.md", import.meta.url), "utf8");
  assert.ok(guide.includes(RELEASE_CERT_SHA256), "docs/PUBLISHING.md must state the pinned key");
});

test("a published asset is never replaced", () => {
  const sha = "1".repeat(64);
  const other = "2".repeat(64);
  const local = { name: "lumen-rxd-wallet-1.4.1.apk", size: 2_191_927, sha256: sha };
  assert.equal(assetPlan(undefined, local), "upload");
  assert.equal(assetPlan({ name: local.name, size: local.size, digest: `sha256:${sha}` }, local), "skip");
  // The 1.4.0 case: the same size, signed with another key.
  assert.throws(
    () => assetPlan({ name: local.name, size: local.size, digest: `sha256:${other}` }, local),
    /new version/,
  );
  assert.throws(() => assetPlan({ name: local.name, size: local.size, digest: null }, local), /new version/);
});

test("an artifact is published only as built, from the commit it was built from", () => {
  const sha = "1".repeat(64);
  const record = { commit: "c".repeat(40), sha256: sha };
  assert.equal(checkBuildRecord(record, sha), record.commit);
  assert.throws(() => checkBuildRecord(record, "2".repeat(64)), /changed since/);
  assert.throws(() => checkBuildRecord(undefined, sha), /no build record/);
});

test("the release is two APKs, one per ABI group", () => {
  assert.deepEqual(apkArtifacts("1.6.0"), [
    { abiGroup: "arm", abis: ["arm64-v8a", "armeabi-v7a"], file: "lumen-rxd-wallet-1.6.0-arm.apk" },
    { abiGroup: "intel", abis: ["x86", "x86_64"], file: "lumen-rxd-wallet-1.6.0-intel.apk" },
  ]);
});

// `jar tf` on an APK and on a bundle (cut down).
const APK_LISTING = `AndroidManifest.xml
classes.dex
lib/arm64-v8a/libbarhopper_v3.so
lib/arm64-v8a/libimage_processing_util_jni.so
lib/armeabi-v7a/libbarhopper_v3.so
res/xml/file_paths.xml
assets/public/index.html
`;
const AAB_LISTING = `base/manifest/AndroidManifest.xml
base/lib/x86_64/libbarhopper_v3.so
base/lib/arm64-v8a/libbarhopper_v3.so
base/lib/x86/libbarhopper_v3.so
base/lib/armeabi-v7a/libbarhopper_v3.so
base/assets/public/lib/x86/not-native.js
BundleConfig.pb
`;

test("the native ABIs are read from an archive listing", () => {
  assert.deepEqual(nativeAbis(APK_LISTING), ["arm64-v8a", "armeabi-v7a"]);
  assert.deepEqual(nativeAbis(AAB_LISTING), ["arm64-v8a", "armeabi-v7a", "x86", "x86_64"]);
  assert.deepEqual(nativeAbis("AndroidManifest.xml\n"), []);
});

test("an archive must carry exactly the expected ABIs", () => {
  assert.doesNotThrow(() => checkAbis(["arm64-v8a", "armeabi-v7a"], ["armeabi-v7a", "arm64-v8a"]));
  // A universal file, an Intel file named arm, one missing ABI, no native code.
  assert.throws(() => checkAbis(["arm64-v8a", "armeabi-v7a", "x86", "x86_64"], ["arm64-v8a", "armeabi-v7a"]), /x86/);
  assert.throws(() => checkAbis(["x86", "x86_64"], ["arm64-v8a", "armeabi-v7a"]), /arm64-v8a/);
  assert.throws(() => checkAbis(["arm64-v8a"], ["arm64-v8a", "armeabi-v7a"]), /armeabi-v7a/);
  assert.throws(() => checkAbis([], ["x86", "x86_64"]), /none/);
});

test("both APKs are published, or neither", () => {
  const arm = "lumen-rxd-wallet-1.6.0-arm.apk";
  const intel = "lumen-rxd-wallet-1.6.0-intel.apk";
  assert.deepEqual(checkApks("1.6.0", () => true), apkArtifacts("1.6.0"));
  assert.throws(() => checkApks("1.6.0", (file) => file === arm), new RegExp(intel));
  assert.throws(() => checkApks("1.6.0", (file) => file === intel), new RegExp(arm));
  assert.throws(() => checkApks("1.6.0", () => false), /npm run release/);
});

test("a release needs Firebase's settings file", () => {
  assert.match(checkPushSettings(false), /android\/app\/google-services\.json/);
  assert.equal(checkPushSettings(true), null);
});
