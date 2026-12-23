package com.rxdexplorer.lumen;

import androidx.core.app.NotificationManagerCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * What the push plugin cannot tell the JS side: whether this build has Firebase's
 * settings, and whether Android shows this app's notifications.
 *
 * Google's services plugin turns android/app/google-services.json into string
 * resources, and the file is not in the repository. In a build without it the
 * push plugin's register and unregister crash the app, so src/lib/pushPlugin.ts
 * asks here first.
 */
@CapacitorPlugin(name = "PushSupport")
public class PushSupportPlugin extends Plugin {

    @PluginMethod
    public void isConfigured(PluginCall call) {
        // Looked up by name: R.string.google_app_id does not exist without the file.
        int id = getContext().getResources().getIdentifier("google_app_id", "string", getContext().getPackageName());
        JSObject ret = new JSObject();
        ret.put("configured", id != 0);
        call.resolve(ret);
    }

    /** The app's switch in Android's settings. Below Android 13 the push plugin always answers "granted". */
    @PluginMethod
    public void notificationsEnabled(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("enabled", NotificationManagerCompat.from(getContext()).areNotificationsEnabled());
        call.resolve(ret);
    }
}
