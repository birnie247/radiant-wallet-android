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

    @PluginMethod
    public void get(PluginCall call) {
        String key = required(call, "key");
        if (key == null) return;
        String value = records().getString(key, null);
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
        if (value.equals(records().getString(key, null))) {
            commit(call, records().edit().remove(key));
        } else {
            call.resolve();
        }
    }

    @PluginMethod
    public void clear(PluginCall call) {
        commit(call, records().edit().clear());
    }

    /** The option, or null after the call was rejected for want of it. */
    private static String required(PluginCall call, String name) {
        String value = call.getString(name);
        if (value != null && !value.isEmpty()) return value;
        call.reject("Missing " + name);
        return null;
    }

    private static void commit(PluginCall call, SharedPreferences.Editor change) {
        boolean written;
        try {
            written = change.commit();
        } catch (RuntimeException e) {
            written = false;
        }
        if (written) call.resolve();
        else call.reject("Could not write the payment record");
    }
}
