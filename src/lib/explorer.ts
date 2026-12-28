/**
 * Block explorer links for a transaction.
 *
 * `rxdexplorer.com` is the default, and links use its `/tx/<txid>` path.
 * `radiantexplorer.com` was the default before and stays on the native
 * allowlist, as do the older explorers.
 *
 * The host here must be in `ALLOWED_HOSTS` in OpenUrlPlugin.java, or the phone
 * refuses to open the link.
 */
export const EXPLORER_TX_BASE = "https://rxdexplorer.com/tx/";

/** Radiant transaction ids are 64 hex characters. */
export function isTxid(value: string): boolean {
  return /^[0-9a-f]{64}$/i.test(value.trim());
}

/**
 * Explorer URL for a transaction, or null when the txid is not well formed.
 *
 * Returning null rather than a malformed link matters because the URL is handed
 * to the OS: the native plugin only accepts https on an allowlisted host, and
 * this keeps a bad value from ever reaching it.
 */
export function explorerTxUrl(txid: string): string | null {
  const value = txid.trim().toLowerCase();
  return isTxid(value) ? `${EXPLORER_TX_BASE}${value}` : null;
}
