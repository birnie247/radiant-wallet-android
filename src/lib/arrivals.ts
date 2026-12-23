import type { HistoryEntry } from "./history";

/**
 * Whether a history just loaded holds an incoming payment not seen before, and
 * every payment seen by now. `seen` is null for the first load after an unlock,
 * which only says what was there already. For whole loads only: rows kept from
 * an earlier one say nothing new.
 *
 * A new row that could not be read in full waits for a later load: until then
 * the change of a payment sent can look like a payment received.
 */
export function arrivals(
  seen: ReadonlySet<string> | null,
  history: HistoryEntry[],
): { seen: Set<string>; arrived: boolean } {
  const fresh = history.filter((row) => !seen || (row.bound && !seen.has(row.txid)));
  return {
    seen: new Set([...(seen ?? []), ...fresh.map((row) => row.txid)]),
    arrived: seen !== null && fresh.some((row) => row.direction === "received"),
  };
}
