import type { HistoryEntry } from "./history";

/**
 * The addresses of the last payments sent, newest first, each once. Read from
 * the history the wallet has loaded; nothing is stored.
 */
export function recentRecipients(history: HistoryEntry[] | null, limit = 5): string[] {
  const paid = (history ?? []).flatMap((entry) => entry.paidTo ?? []);
  return [...new Set(paid)].slice(0, limit);
}
