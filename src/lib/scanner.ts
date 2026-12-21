/**
 * The QR code reader: Google's ML Kit through `@capacitor-mlkit/barcode-scanning`.
 *
 * Only `startScan()` is used. It draws the camera behind the WebView, so while
 * it runs the page must be see-through: `startScanning` adds the `scanning`
 * class to `body` and its stop function removes it, so the class and the camera
 * always go together. `scan()` and the Google scanner module are never used:
 * they need a download from Play Services, and the app must start on a phone
 * without them.
 */
import { Capacitor } from "@capacitor/core";
import { BarcodeFormat, BarcodeScanner, LensFacing, type PermissionStatus } from "@capacitor-mlkit/barcode-scanning";
import { beginSystemPrompt } from "./systemPrompt";

/** Native app and the plugin says the device can scan. False on any error. */
export async function scannerAvailable(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    return (await BarcodeScanner.isSupported()).supported;
  } catch {
    return false;
  }
}

/** "blocked" means Android will not ask again. */
export type CameraPermission = "granted" | "ask" | "blocked";

function toPermission(status: PermissionStatus): CameraPermission {
  if (status.camera === "granted") return "granted";
  return status.camera === "denied" ? "blocked" : "ask";
}

export async function cameraPermission(): Promise<CameraPermission> {
  return toPermission(await BarcodeScanner.checkPermissions());
}

/** Android's prompt can hide the page for a moment: the auto-lock is told it is up. */
export async function requestCamera(): Promise<CameraPermission> {
  const end = beginSystemPrompt();
  try {
    return toPermission(await BarcodeScanner.requestPermissions());
  } finally {
    end();
  }
}

/** Start the camera behind the page. Resolves to a stop function that is safe to call twice. */
export async function startScanning(onCodes: (texts: string[]) => void): Promise<() => Promise<void>> {
  let stopped = false;
  const listener = await BarcodeScanner.addListener("barcodesScanned", (event) => {
    if (!stopped) onCodes(event.barcodes.flatMap((barcode) => barcode.rawValue ?? []));
  });
  let stopping: Promise<void> | null = null;
  const stop = () => {
    stopping ??= (async () => {
      stopped = true;
      try {
        await BarcodeScanner.stopScan();
      } finally {
        document.body.classList.remove("scanning");
        await listener.remove();
      }
    })();
    return stopping;
  };
  document.body.classList.add("scanning");
  try {
    await BarcodeScanner.startScan({ formats: [BarcodeFormat.QrCode], lensFacing: LensFacing.Back });
  } catch (e) {
    await stop().catch(() => undefined);
    throw e;
  }
  return stop;
}

export async function torchAvailable(): Promise<boolean> {
  try {
    return (await BarcodeScanner.isTorchAvailable()).available;
  } catch {
    return false;
  }
}

/**
 * Resolves to the plugin's own record of the toggle, not the torch's real
 * state: the plugin reports it on whether or not this camera has a flash.
 * `isTorchAvailable` only says the device has a flash somewhere, not that this
 * camera has one.
 */
export async function toggleTorch(): Promise<boolean> {
  await BarcodeScanner.toggleTorch();
  return (await BarcodeScanner.isTorchEnabled()).enabled;
}

export async function openCameraSettings(): Promise<void> {
  await BarcodeScanner.openSettings();
}
