package com.rxdexplorer.lumen;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Tells the JS side whether this build has Firebase's settings.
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
}
