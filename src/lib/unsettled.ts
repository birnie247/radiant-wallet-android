import type { ElectrumClient } from "@radiant-core/sdk";
import { verifyTxid } from "./spv";

/**
 * Payments whose broadcast failed. A timed-out broadcast may still have gone
 * out, and once the next refresh shows its change, a new payment is built from
 * that change and pays twice. So nothing new is built until the server says
 * what happened. Keyed by the unlocked wallet's secrets: a lock forgets them.
 */
const unsettled = new WeakMap<object, string>();

export function markUnsettled(wallet: object, txid: string): void {
  unsettled.set(wallet, txid);
}

/** The payment went out after all, on a later try. */
export function forgetUnsettled(wallet: object): void {
  unsettled.delete(wallet);
}

const UNKNOWN_TX = /no such mempool or blockchain transaction/i;

/**
 * The txid of an earlier payment that did go out, or null when there is none or
 * the server has never seen it, so another may be built. Throws when that cannot
 * be told; the payment then stays unsettled.
 */
export async function earlierPaymentSent(
  client: ElectrumClient,
  wallet: object,
): Promise<string | null> {
  const txid = unsettled.get(wallet);
  if (!txid) return null;
  let raw: unknown;
  try {
    raw = await client.request("blockchain.transaction.get", txid);
  } catch (e) {
    if (!UNKNOWN_TX.test((e as Error)?.message ?? "")) throw e;
    unsettled.delete(wallet);
    return null;
  }
  // Only a server that received it can produce bytes that hash to its txid.
  if (typeof raw !== "string" || !(await verifyTxid(raw, txid))) {
    throw new Error("the server's copy of it does not match");
  }
  unsettled.delete(wallet);
  return txid;
}
