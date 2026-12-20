import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.rxdexplorer.lumen",
  appName: "Lumen RXD Wallet",
  webDir: "dist",
  // Capacitor's default logs every plugin result in debuggable builds, and the
  // biometric plugin returns the decrypted wallet secrets, recovery phrase
  // included, so logcat (and any bug report) would hold them.
  loggingBehavior: "none",
  android: {
    // The wallet never loads remote content, so mixed content stays off.
    allowMixedContent: false,
    backgroundColor: "#000000",
    // HIGH-1: Capacitor's default is "debuggable builds only", but state it
    // explicitly so a stray debug build cannot expose the JS context (and the
    // decrypted mnemonic) to chrome://inspect over adb.
    // NOTE: MainActivity.hardenWebView() also forces this off natively, because
    // Capacitor applies the config only at bridge creation — this flag alone is
    // not sufficient to guarantee it.
    webContentsDebuggingEnabled: false,
  },
  server: {
    // An https scheme gives the WebView a secure context, which the clipboard
    // API and Web Crypto both require.
    androidScheme: "https",
  },
};

export default config;
