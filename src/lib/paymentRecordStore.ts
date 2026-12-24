/**
 * Where the payment record is kept (see unsettled.ts). In the Android app that is
 * the app's private storage, and a change is on disk before its call resolves; the
 * WebView writes its own localStorage to disk only about a second later. In a
 * browser it is localStorage. Native half: PaymentRecordPlugin.java.
 */
import { Capacitor, registerPlugin } from "@capacitor/core";

/** Every key kept here starts with this. */
export const RECORD_PREFIX = "rxd.wallet.unsettled.";

/** Each call rejects when the storage cannot be used. */
interface PaymentRecordStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  /** Remove the entry only if it still is `value`. */
  removeIf(key: string, value: string): Promise<void>;
  clear(): Promise<void>;
}

interface PaymentRecordApi {
  get(options: { key: string }): Promise<{ value: string | null }>;
  set(options: { key: string; value: string }): Promise<void>;
  removeIf(options: { key: string; value: string }): Promise<void>;
  clear(): Promise<void>;
}

const PaymentRecord = registerPlugin<PaymentRecordApi>("PaymentRecord");

const onAndroid: PaymentRecordStore = {
  get: async (key) => (await PaymentRecord.get({ key })).value,
  set: (key, value) => PaymentRecord.set({ key, value }),
  removeIf: (key, value) => PaymentRecord.removeIf({ key, value }),
  clear: () => PaymentRecord.clear(),
};

const inBrowser: PaymentRecordStore = {
  get: async (key) => localStorage.getItem(key),
  set: async (key, value) => localStorage.setItem(key, value),
  removeIf: async (key, value) => {
    if (localStorage.getItem(key) === value) localStorage.removeItem(key);
  },
  clear: async () => {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(RECORD_PREFIX)) localStorage.removeItem(key);
    }
  },
};

export const paymentRecordStore = Capacitor.isNativePlatform() ? onAndroid : inBrowser;
