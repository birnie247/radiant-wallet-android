package com.rxdexplorer.lumen;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Color;
import android.view.Window;

import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Keeps the status bar's clock and icons, and the navigation bar's handle,
 * readable on the theme chosen in the app, which can differ from the phone's
 * (see src/lib/themeBars.ts).
 *
 * On recent versions of Android and WebView the page itself is drawn under the
 * bars. On older ones they lie on their own colours, or on the window's ground,
 * which all follow the phone. So those are set to the page's ground as well.
 *
 * The ground is remembered, and painted at the next start until the page draws.
 */
@CapacitorPlugin(name = "ThemeBars")
public class ThemeBarsPlugin extends Plugin {

    private static final String FILE = "theme_bars";

    /** The page's ground, and whether it is light. Null until the page has said, in this run or an earlier one. */
    private Integer ground;
    private boolean light;

    @Override
    public void load() {
        SharedPreferences last = lastGround();
        if (!last.contains("ground")) return;
        ground = last.getInt("ground", Color.BLACK);
        light = last.getBoolean("light", false);
        paint();
        // Until the page draws, the WebView has the one colour in capacitor.config.ts.
        getBridge().getWebView().setBackgroundColor(ground);
        // Capacitor's own SystemBars plugin has put its first style in this queue already.
        getBridge().executeOnMainThread(this::paint);
    }

    private SharedPreferences lastGround() {
        return getContext().getSharedPreferences(FILE, Context.MODE_PRIVATE);
    }

    @PluginMethod
    public void apply(PluginCall call) {
        final int color;
        try {
            color = Color.parseColor(call.getString("ground", ""));
        } catch (RuntimeException e) { // an empty string is not an IllegalArgumentException
            call.reject("Not a colour");
            return;
        }
        final boolean isLight = Boolean.TRUE.equals(call.getBoolean("light", Boolean.FALSE));
        if (getActivity() == null) {
            call.reject("No foreground activity");
            return;
        }
        getActivity().runOnUiThread(() -> {
            ground = color;
            light = isLight;
            paint();
            lastGround().edit().putInt("ground", color).putBoolean("light", isLight).apply();
            call.resolve();
        });
    }

    /** Capacitor's own SystemBars plugin puts the phone's style back here, so this runs after it. */
    @Override
    protected void handleOnConfigurationChanged(Configuration newConfig) {
        super.handleOnConfigurationChanged(newConfig);
        if (getActivity() != null) getActivity().getWindow().getDecorView().post(this::paint);
    }

    /** The bar colours are deprecated: Android 15 ignores them, as the page is under the bars there. */
    @SuppressWarnings("deprecation")
    private void paint() {
        if (ground == null || getActivity() == null) return;
        Window window = getActivity().getWindow();
        window.setStatusBarColor(ground);
        window.setNavigationBarColor(ground);
        window.getDecorView().setBackgroundColor(ground);
        // "Light bars" are light grounds, with dark icons on them.
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(window, window.getDecorView());
        bars.setAppearanceLightStatusBars(light);
        bars.setAppearanceLightNavigationBars(light);
    }
}
