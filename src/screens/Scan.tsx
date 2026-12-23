import { useEffect, useState } from "react";
import { useBack } from "../lib/back";
import { parseRecipient } from "../lib/recipient";
import {
  cameraPermission,
  openCameraSettings,
  requestCamera,
  startScanning,
  toggleTorch,
  torchAvailable,
  type CameraPermission,
} from "../lib/scanner";
import { styleBarsForScanner } from "../lib/themeBars";
import { Icon } from "../components/Icon";

/** How long a refused code's reason stays on screen. */
const REASON_MS = 4000;

/**
 * The full-screen scanner, drawn over the Send form it fills so the form keeps
 * what was typed. The camera runs only while this is mounted and the app is in
 * front: it stops on Close, on unmount (which a lock causes) and when the app
 * goes to the background.
 */
export default function Scan({ onResult, onClose }: { onResult: (text: string) => void; onClose: () => void }) {
  const [permission, setPermission] = useState<CameraPermission | null>(null);
  const [failed, setFailed] = useState(false);
  const [started, setStarted] = useState(false);
  const [torch, setTorch] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [reason, setReason] = useState("");
  useBack(true, () => {
    onClose();
    return true;
  });

  useEffect(styleBarsForScanner, []);

  // Ask at once on first use; the explanation shows only after a refusal.
  // Not once closed: Android's prompt would show with no scanner behind it.
  useEffect(() => {
    let alive = true;
    cameraPermission()
      .then((p) => (alive && p === "ask" ? requestCamera() : p))
      .then(
        (p) => alive && setPermission(p),
        () => alive && setFailed(true),
      );
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (permission !== "granted") return;
    let alive = true;
    let stop: (() => Promise<void>) | null = null;
    let lastRefused = "";
    let fade = 0;
    const end = () => {
      alive = false;
      void stop?.().catch(() => undefined);
    };

    startScanning((texts) => {
      if (!alive) return;
      const found = texts.find((text) => parseRecipient(text).kind !== "invalid");
      if (found !== undefined) {
        end();
        onResult(found);
        return;
      }
      // The same refused code is in every frame while it is in view: say why once.
      const refused = texts[0];
      if (refused === undefined || refused === lastRefused) return;
      lastRefused = refused;
      const parsed = parseRecipient(refused);
      if (parsed.kind === "invalid") setReason(parsed.reason);
      clearTimeout(fade);
      fade = window.setTimeout(() => setReason(""), REASON_MS);
    }).then(
      (s) => {
        stop = s;
        if (!alive) return void s().catch(() => undefined);
        setStarted(true);
        void torchAvailable().then((t) => alive && setTorch(t));
      },
      () => alive && setFailed(true),
    );

    // Only while the camera runs: the permission prompt can hide the page for a
    // moment, and that must not close the scanner.
    const onVisibility = () => {
      if (document.visibilityState !== "hidden") return;
      end();
      onClose();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      clearTimeout(fade);
      end();
    };
  }, [permission]);

  const refused = permission === "ask" || permission === "blocked";
  return (
    <div className="scan-overlay" role="dialog" aria-modal="true" aria-labelledby="scan-title">
      <div className="topbar">
        <button className="icon-btn" aria-label="Close scanner" onClick={onClose}>
          <Icon name="close" />
        </button>
        <h1 id="scan-title">Scan a QR code</h1>
        {torch && (
          <button
            className="btn small ghost"
            aria-label="Torch"
            aria-pressed={torchOn}
            onClick={() => void toggleTorch().then(setTorchOn, () => setTorch(false))}
          >
            Torch
          </button>
        )}
      </div>
      {started && (
        <>
          <div className="scan-frame" />
          <div className="scan-hint">Point at a Radiant address or a .rxd name</div>
          {reason && <div className="error">{reason}</div>}
        </>
      )}
      {refused && (
        <div className="card">
          <p>Lumen needs the camera to read QR codes. Nothing is recorded or saved.</p>
          {permission === "ask" ? (
            <button className="btn primary" onClick={() => void requestCamera().then(setPermission, () => setFailed(true))}>
              Allow camera
            </button>
          ) : (
            <button className="btn primary" onClick={() => void openCameraSettings()}>
              Open Android settings
            </button>
          )}
        </div>
      )}
      {failed && <div className="error">Could not start the camera.</div>}
    </div>
  );
}
