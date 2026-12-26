package dev.pro8.homeview.direct;

import android.accessibilityservice.AccessibilityService;
import android.os.Handler;
import android.os.Looper;
import android.view.accessibility.AccessibilityEvent;

/**
 * Accessibility half of the desktop guardian: watches only which
 * package owns the foreground window (never reads screen content).
 * When a Huawei home surface appears (boot, Home key, firmware
 * resetting the default desktop), pull HomeView back after a short
 * settle delay, like aerial-tv's HomeGuardService.
 */
public final class HomeGuardService extends AccessibilityService {
    private static HomeGuardService instance;

    /** Idle lock (Settings > 显示与待机 > 锁屏): GLOBAL_ACTION_LOCK_SCREEN
     *  needs API 28+; HomeView phone-test minSdk is 29. Returns false when
     *  the guard accessibility service is not enabled. */
    static boolean lockScreen() {
        HomeGuardService service = instance;
        return service != null && service.performGlobalAction(GLOBAL_ACTION_LOCK_SCREEN);
    }

    private final Handler handler = new Handler(Looper.getMainLooper());
    private String lastVendorHome;
    private final Runnable pullUp = new Runnable() {
        @Override public void run() {
            if (lastVendorHome != null) HomeGuard.launchHome(HomeGuardService.this,
                    "vendor home foreground: " + lastVendorHome);
        }
    };

    @Override public void onAccessibilityEvent(AccessibilityEvent event) {
        if (event == null || event.getEventType() != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return;
        CharSequence pkg = event.getPackageName();
        if (pkg == null) return;
        String name = pkg.toString();
        if (getPackageName().equals(name)) {
            lastVendorHome = null;
            handler.removeCallbacks(pullUp);
            return;
        }
        if (HomeGuard.isVendorHome(name) && HomeGuard.enabled(this)) {
            lastVendorHome = name;
            handler.removeCallbacks(pullUp);
            handler.postDelayed(pullUp, 600);
        }
    }

    @Override public void onInterrupt() { }

    @Override public void onServiceConnected() {
        super.onServiceConnected();
        instance = this;
        HomeGuard.startService(this, false);
    }

    @Override public boolean onUnbind(android.content.Intent intent) {
        if (instance == this) instance = null;
        handler.removeCallbacks(pullUp);
        return super.onUnbind(intent);
    }
}
