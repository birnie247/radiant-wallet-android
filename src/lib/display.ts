/** Display settings, kept in the phone's ordinary app storage and removed with the wallet. */

import { styleSystemBars } from "./themeBars";

/** "system" follows the phone's setting. */
export type ThemeChoice = "system" | "dark" | "light";

/** Also read by public/startup.js, which sets the theme before the first paint. */
const THEME_KEY = "rxd.display.theme";
/** Holds while the phone is set to light. */
export const PHONE_IS_LIGHT = "(prefers-color-scheme: light)";
/** The ground of each theme: --bg in styles.css. */
const GROUND = { dark: "#000000", light: "#f4f7f8" };

export function loadTheme(): ThemeChoice {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    return stored === "dark" || stored === "light" ? stored : "system";
  } catch {
    return "system";
  }
}

export function saveTheme(choice: ThemeChoice): void {
  try {
    localStorage.setItem(THEME_KEY, choice);
  } catch {
    /* ignore storage failure */
  }
}

export function resolveTheme(choice: ThemeChoice, systemPrefersLight: boolean): "dark" | "light" {
  if (choice !== "system") return choice;
  return systemPrefersLight ? "light" : "dark";
}

/** Put the choice on the page, its theme colour and Android's system bars. */
export function applyTheme(choice: ThemeChoice): void {
  const root = document.documentElement;
  if (choice === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", choice);
  const theme = resolveTheme(choice, matchMedia(PHONE_IS_LIGHT).matches);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", GROUND[theme]);
  styleSystemBars(theme === "light", GROUND[theme]);
}

const HIDE_BALANCE_KEY = "rxd.display.hideBalance";

/** Whether the balance and the amounts of past payments show as dots. Off by default. */
export function loadHideBalance(): boolean {
  try {
    return localStorage.getItem(HIDE_BALANCE_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveHideBalance(hidden: boolean): void {
  try {
    if (hidden) localStorage.setItem(HIDE_BALANCE_KEY, "1");
    else localStorage.removeItem(HIDE_BALANCE_KEY);
  } catch {
    /* ignore storage failure */
  }
}
