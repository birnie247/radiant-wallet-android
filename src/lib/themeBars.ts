/**
 * The clock and icons in Android's status bar, and the navigation bar's handle.
 * They follow the phone's theme by themselves; the app can be set to the other
 * one, so it says which ground they lie on. Native half: ThemeBarsPlugin.java.
 */
import { Capacitor, registerPlugin } from "@capacitor/core";

interface ThemeBarsApi {
  apply(options: { light: boolean; ground: string }): Promise<void>;
}

const ThemeBars = registerPlugin<ThemeBarsApi>("ThemeBars");

const DARK = { light: false, ground: "#000000" };
/** What the page needs, also while the scanner lies over it. */
let page = DARK;
let scanning = false;

/** Best effort. */
function apply(): void {
  if (!Capacitor.isNativePlatform()) return;
  void ThemeBars.apply(scanning ? DARK : page).catch(() => undefined);
}

/** Make the bars readable on a page with this ground (#rrggbb). */
export function styleSystemBars(light: boolean, ground: string): void {
  page = { light, ground };
  apply();
}

/** The scanner is dark in both themes. Returns what gives the bars back to the page. */
export function styleBarsForScanner(): () => void {
  scanning = true;
  apply();
  return () => {
    scanning = false;
    apply();
  };
}
