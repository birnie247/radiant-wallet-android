/** Display settings, kept in the phone's ordinary app storage and removed with the wallet. */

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
