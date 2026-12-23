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

/** Make the bars readable on a page with this ground (#rrggbb). Best effort. */
export function styleSystemBars(light: boolean, ground: string): void {
  if (!Capacitor.isNativePlatform()) return;
  void ThemeBars.apply({ light, ground }).catch(() => undefined);
}
