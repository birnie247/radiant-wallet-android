package com.rxdexplorer.lumen;

import android.content.Context;
import android.content.SharedPreferences;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

/**
 * Keeps the transaction ID of a payment that may have gone out (see
 * src/lib/paymentRecordStore.ts).
 *
 * The payment is broadcast only once its record is on disk, so every change here
 * uses commit(), which returns after the file is written, and never apply().
 */
@CapacitorPlugin(name = "PaymentRecord")
public class PaymentRecordPlugin extends Plugin {

    private static final String FILE = "payment_record";

    private SharedPreferences records() {
        return getContext().getSharedPreferences(FILE, Context.MODE_PRIVATE);
    }

    /** What is kept under this key, or null. Anything but a string was not written here, and is no record. */
    private String kept(String key) {
        try {
            return records().getString(key, null);
        } catch (ClassCastException e) {
            return null;
        }
    }

    @PluginMethod
    public void get(PluginCall call) {
        String key = required(call, "key");
        if (key == null) return;
        String value = kept(key);
        JSObject result = new JSObject();
        result.put("value", value == null ? JSONObject.NULL : value);
        call.resolve(result);
    }

    @PluginMethod
    public void set(PluginCall call) {
        String key = required(call, "key");
        if (key == null) return;
        String value = required(call, "value");
        if (value == null) return;
        commit(call, records().edit().putString(key, value));
    }

    /** Removes the entry only if it still is this value: a newer payment's record stays. */
    @PluginMethod
    public void removeIf(PluginCall call) {
        String key = required(call, "key");
        if (key == null) return;
        String value = required(call, "value");
        if (value == null) return;
        if (value.equals(kept(key))) {
            commit(call, records().edit().remove(key));
        } else {
            call.resolve();
        }
    }

    /** When the empty file cannot be written, the file itself goes: a deleted wallet leaves nothing. */
    @PluginMethod
    public void clear(PluginCall call) {
        if (written(records().edit().clear()) || getContext().deleteSharedPreferences(FILE)) call.resolve();
        else call.reject("Could not clear the payment record");
    }

    /** The option, or null after the call was rejected for want of it. */
    private static String required(PluginCall call, String name) {
        String value = call.getString(name);
        if (value != null && !value.isEmpty()) return value;
        call.reject("Missing " + name);
        return null;
    }

    private static void commit(PluginCall call, SharedPreferences.Editor change) {
        if (written(change)) call.resolve();
        else call.reject("Could not write the payment record");
    }

    /** True once the change is on disk. */
    private static boolean written(SharedPreferences.Editor change) {
        try {
            return change.commit();
        } catch (RuntimeException e) {
            return false;
        }
    }
}
