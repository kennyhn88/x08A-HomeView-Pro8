package dev.pro8.homeview.direct;

import android.app.Notification;
import android.app.Service;

/** startForeground with an explicit type on API 29+ (Android 14+ enforces
 *  the manifest-declared type); reflection keeps the API 28 mainline build
 *  compiling. Types: mediaPlayback=2, microphone=128, specialUse=1073741824. */
final class Fgs {
    static final int MEDIA_PLAYBACK = 2;
    static final int MICROPHONE = 128;
    static final int SPECIAL_USE = 1073741824;

    static void start(Service service, int id, Notification notification, int type) {
        if (android.os.Build.VERSION.SDK_INT >= 29) {
            try {
                Service.class.getMethod("startForeground", int.class, Notification.class, int.class)
                    .invoke(service, id, notification, type);
                return;
            } catch (Exception ignored) { }
        }
        service.startForeground(id, notification);
    }
}
