package dev.pro8.homeview.direct;

import android.content.Context;
import android.content.Intent;
import android.provider.Settings;
import android.util.Log;

/**
 * Desktop guardian (aerial-tv style): Huawei firmware resets the default
 * HOME role to its own launcher on reboot, so being "default desktop" is
 * not enough. When enabled (default on, toggle in Settings), HomeView
 * pulls itself to the front after boot and whenever a Huawei home
 * surface comes to the foreground (via the accessibility service).
 * Only Huawei home packages are intercepted, so deliberately opening
 * other apps never fights the user; turning the toggle off stops all
 * of it.
 */
final class HomeGuard {
    private static final String TAG = "HomeViewGuard";
    private static final String KEY = "home_guard_v324";

    private HomeGuard() {}

    static boolean enabled(Context context) {
        return context.getSharedPreferences("homeview_pro8", Context.MODE_PRIVATE)
                .getBoolean(KEY, true);
    }

    static boolean toggle(Context context) {
        boolean next = !enabled(context);
        context.getSharedPreferences("homeview_pro8", Context.MODE_PRIVATE)
                .edit().putBoolean(KEY, next).apply();
        Log.i(TAG, "guard toggled " + next);
        return next;
    }

    /** Huawei home surfaces seen on the Xiaojingling. */
    static boolean isVendorHome(String pkg) {
        return "com.huawei.android.launcher".equals(pkg)
                || "com.huawei.educenter".equals(pkg)
                || "com.huawei.kidpad.launcher".equals(pkg);
    }

    static boolean accessibilityEnabled(Context context) {
        try {
            String list = Settings.Secure.getString(context.getContentResolver(),
                    Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
            return list != null && list.contains(context.getPackageName()
                    + "/" + HomeGuardService.class.getName());
        } catch (Exception e) { return false; }
    }

    static boolean overlayGranted(Context context) {
        try { return Settings.canDrawOverlays(context); }
        catch (Exception e) { return false; }
    }

    /** Bring HomeView to the front; overlay permission exempts the
     *  Android 10+ background-activity-start restriction. */
    static void launchHome(Context context, String reason) {
        if (!enabled(context)) return;
        Log.i(TAG, "launch home: " + reason + " overlay=" + overlayGranted(context));
        try { context.startActivity(HomeActivity.homeIntent(context)); }
        catch (RuntimeException e) { Log.w(TAG, "launch failed", e); }
    }

    /** Start the sticky foreground service that survives boot and
     *  performs the delayed post-boot pull-up. */
    static void startService(Context context, boolean bootPullUp) {
        if (!enabled(context)) return;
        try {
            Intent intent = new Intent(context, ReturnOverlayService.class)
                    .putExtra("show_overlay", false)
                    .putExtra("guard_boot", bootPullUp);
            if (android.os.Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent);
            else context.startService(intent);
        } catch (RuntimeException e) { Log.w(TAG, "guard service start failed", e); }
    }
}
