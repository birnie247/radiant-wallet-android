/**
 * The phone's side of payment notifications: Android's permission, the channel
 * and the push address, through `@capacitor/push-notifications`.
 *
 * Only `getPushAddress` and `giveUpPushAddress` reach Google. The plugin's
 * register and unregister crash the app in a build without Firebase's settings,
 * so both ask `pushConfigured` first.
 */
import { Capacitor, registerPlugin } from "@capacitor/core";
import { PushNotifications } from "@capacitor/push-notifications";
import { beginSystemPrompt } from "./systemPrompt";

interface PushSupportApi {
  isConfigured(): Promise<{ configured: boolean }>;
  notificationsEnabled(): Promise<{ enabled: boolean }>;
}

const PushSupport = registerPlugin<PushSupportApi>("PushSupport");

const ADDRESS_TIMEOUT_MS = 15_000;

/** Whether this build has Firebase's settings. False in a browser and on any error. */
export async function pushConfigured(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    return (await PushSupport.isConfigured()).configured;
  } catch {
    return false;
  }
}

/** Whether Android shows the app's notifications, on every Android version. False in a browser. */
export async function notificationsAllowed(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  return (await PushSupport.notificationsEnabled()).enabled;
}

/** Android's prompt can hide the page for a moment: the auto-lock is told it is up. */
export async function askForNotifications(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  const end = beginSystemPrompt();
  try {
    await PushNotifications.requestPermissions();
  } finally {
    end();
  }
  return notificationsAllowed();
}

/** This phone's push address from Google, or null on any error or after 15 seconds. */
export async function getPushAddress(): Promise<string | null> {
  if (!(await pushConfigured())) return null;
  let answer: (address: string | null) => void = () => undefined;
  const answered = new Promise<string | null>((resolve) => (answer = resolve));
  const timer = setTimeout(() => answer(null), ADDRESS_TIMEOUT_MS);
  let asked = false;
  const listeners = [
    PushNotifications.addListener("registration", ({ value }) => {
      if (asked) answer(value || null);
    }),
    PushNotifications.addListener("registrationError", () => {
      if (asked) answer(null);
    }),
  ];
  void (async () => {
    await Promise.all(listeners);
    // The plugin keeps events nobody listened for and hands them to the next
    // listener: perhaps an address given up since. They arrive before the answer
    // to this call, which does nothing else here, and are ignored.
    await PushNotifications.checkPermissions();
    asked = true;
    await PushNotifications.register();
  })().catch(() => answer(null));
  try {
    return await answered;
  } finally {
    clearTimeout(timer);
    for (const listener of listeners) void listener.then((l) => l.remove()).catch(() => undefined);
  }
}

/** Ask Google to drop this phone's push address. Best effort: never rejects. */
export async function giveUpPushAddress(): Promise<void> {
  if (!(await pushConfigured())) return;
  try {
    await PushNotifications.unregister();
  } catch {
    /* the server is told separately, and that is what stops the notifications */
  }
}

/** The "Payments" channel, which the user can silence in Android's settings. Best effort. */
export async function ensureChannel(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await PushNotifications.createChannel({ id: "payments", name: "Payments", importance: 3 });
  } catch {
    /* Firebase falls back to a channel of its own */
  }
}
