package dev.pro8.homeview.direct;

import android.content.Context;
import android.content.Intent;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import org.json.JSONObject;
import java.lang.ref.WeakReference;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/**
 * v280: Muse control of the HomeView music app.
 * The music player is WebView JS (frame/hv/music/netease.js) inside the
 * desktop host page. This bridge owns an Android MediaSession (so system
 * controllers / lock screen / headset see HomeView music) and exposes
 * static entry points the echo-muse device commands call by reflection
 * (Kotlin compiles before this Java tree, same pattern as MuseVoice).
 * JS reports state via the HomeViewMusic JavascriptInterface and answers
 * song requests via result(requestId, json).
 */
public final class MusicBridge {
    private static final String TAG = "HomeViewMusic";
    private static final MusicBridge INSTANCE = new MusicBridge();

    private Context appContext;
    private WeakReference<WebView> webViewRef;
    private volatile boolean pageReady;
    private MediaSession session;

    private volatile String title = "";
    private volatile String artist = "";
    private volatile String album = "";
    private volatile boolean playing;
    private volatile boolean loading;
    private volatile long durationMs;
    private volatile long positionMs;
    private volatile long reportedAtElapsed;
    // v283: music was playing when a Muse call started and we paused it;
    // resume on hangup only in that case.
    private volatile boolean pausedForCall;

    private static final class Pending {
        final CountDownLatch latch = new CountDownLatch(1);
        volatile JSONObject result;
    }
    private final Map<String, Pending> pending = new ConcurrentHashMap<>();

    private MusicBridge() {}

    public static MusicBridge instance() { return INSTANCE; }

    public static synchronized void initContext(Context context) {
        if (context == null) return;
        INSTANCE.appContext = context.getApplicationContext();
        INSTANCE.ensureSession();
    }

    static synchronized void attach(Context context, WebView webView) {
        initContext(context);
        INSTANCE.webViewRef = new WeakReference<>(webView);
        INSTANCE.pageReady = false;
    }

    static void pageFinished(boolean local) {
        INSTANCE.pageReady = local;
        Log.i(TAG, "music bridge pageReady=" + local);
    }

    private synchronized void ensureSession() {
        if (session != null || appContext == null) return;
        try {
            session = new MediaSession(appContext, "HomeViewMusic");
            session.setCallback(new MediaSession.Callback() {
                @Override public void onPlay() { pausedForCall = false; dispatch("play"); }
                @Override public void onPause() { pausedForCall = false; dispatch("pause"); }
                @Override public void onSkipToNext() { dispatch("next"); }
                @Override public void onSkipToPrevious() { dispatch("previous"); }
                @Override public void onStop() { pausedForCall = false; dispatch("pause"); }
            }, new Handler(Looper.getMainLooper()));
            publishSession();
        } catch (Throwable e) {
            Log.w(TAG, "MediaSession create failed", e);
            session = null;
        }
    }

    private void publishSession() {
        MediaSession s = session;
        if (s == null) return;
        try {
            boolean hasTrack = !title.isEmpty();
            s.setActive(hasTrack);
            if (!hasTrack) return;
            s.setMetadata(new MediaMetadata.Builder()
                    .putString(MediaMetadata.METADATA_KEY_TITLE, title)
                    .putString(MediaMetadata.METADATA_KEY_ARTIST, artist)
                    .putString(MediaMetadata.METADATA_KEY_ALBUM, album)
                    .putLong(MediaMetadata.METADATA_KEY_DURATION, durationMs)
                    .build());
            long actions = PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE
                    | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_SKIP_TO_NEXT
                    | PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_STOP;
            int state = playing ? PlaybackState.STATE_PLAYING
                    : loading ? PlaybackState.STATE_BUFFERING : PlaybackState.STATE_PAUSED;
            s.setPlaybackState(new PlaybackState.Builder()
                    .setActions(actions)
                    .setState(state, positionMs, playing ? 1f : 0f, SystemClock.elapsedRealtime())
                    .build());
        } catch (Throwable e) {
            Log.w(TAG, "MediaSession publish failed", e);
        }
    }

    @JavascriptInterface
    public void report(String json) {
        try {
            JSONObject d = new JSONObject(json == null ? "{}" : json);
            JSONObject track = d.optJSONObject("track");
            title = track == null ? "" : track.optString("title", "");
            artist = track == null ? "" : track.optString("artist", "");
            album = track == null ? "" : track.optString("album", "");
            playing = d.optBoolean("playing", false);
            loading = d.optBoolean("loading", false);
            durationMs = Math.max(0, d.optLong("duration_ms", 0));
            positionMs = Math.max(0, d.optLong("position_ms", 0));
            reportedAtElapsed = SystemClock.elapsedRealtime();
            ensureSession();
            publishSession();
        } catch (Throwable e) {
            Log.w(TAG, "report failed", e);
        }
    }

    @JavascriptInterface
    public void result(String requestId, String json) {
        Pending p = pending.remove(requestId);
        if (p == null) return;
        try { p.result = new JSONObject(json == null ? "{}" : json); }
        catch (Throwable e) { p.result = new JSONObject(); }
        p.latch.countDown();
    }

    private boolean dispatch(String action) {
        WebView view = webViewRef == null ? null : webViewRef.get();
        if (view == null || !pageReady) return false;
        final String js = "if(window.HVDesktopHost&&HVDesktopHost.action)HVDesktopHost.action("
                + JSONObject.quote(action) + ");";
        view.post(() -> view.evaluateJavascript(js, null));
        return true;
    }

    private JSONObject payload() throws Exception {
        return new JSONObject()
                .put("package", appContext == null ? "io.github.kenny.homeview" : appContext.getPackageName())
                .put("player", "homeview-music")
                .put("title", title.isEmpty() ? JSONObject.NULL : title)
                .put("artist", artist.isEmpty() ? JSONObject.NULL : artist)
                .put("album", album.isEmpty() ? JSONObject.NULL : album);
    }

    /**
     * media.play/pause/next/previous/now_playing against HomeView music.
     * Returns null when HomeView has no track / no live desktop page, so the
     * caller can fall back to other Android media sessions.
     */
    public static JSONObject handle(String name) {
        MusicBridge b = INSTANCE;
        try {
            if ("media.now_playing".equals(name)) {
                if (b.title.isEmpty()) return null;
                return b.payload().put("state", b.playing ? "playing" : b.loading ? "buffering" : "paused");
            }
            String action = "media.play".equals(name) ? "play"
                    : "media.pause".equals(name) ? "pause"
                    : "media.next".equals(name) ? "next"
                    : "media.previous".equals(name) ? "previous" : null;
            if (action == null) return null;
            // Explicit play/pause during a call overrides auto-resume.
            if ("play".equals(action) || "pause".equals(action)) b.pausedForCall = false;
            if (b.title.isEmpty() && !"play".equals(action)) return null;
            if (("play".equals(action) && b.playing) || ("pause".equals(action) && !b.playing && !b.loading)) {
                if (b.title.isEmpty()) return null;
                JSONObject out = b.payload().put("result", "already in requested state");
                if ("play".equals(action)) out.put("music_front", b.bringMusicToFront());
                return out;
            }
            if (!b.dispatch(action)) return null;
            JSONObject out = b.payload().put("result", "sent");
            // v282: resuming playback also surfaces the music page.
            if ("play".equals(action)) out.put("music_front", b.bringMusicToFront());
            return out;
        } catch (Throwable e) {
            Log.w(TAG, "handle " + name + " failed", e);
            return null;
        }
    }

    /**
     * Song request: search title(+artist) in HomeView music and play the best
     * match through the existing NetEase + LuoXue fallback chain. Blocks the
     * calling (command) thread until JS answers or ~55s elapse.
     * Returns {ok,title,artist,album,state} or {ok:false,error,message}.
     */
    public static JSONObject playSong(String title, String artist) {
        return playSong(title, artist, false);
    }

    /** v283: mv=true opens the Bilibili MV fullscreen for the matched song. */
    public static JSONObject playSong(String title, String artist, boolean mv) {
        MusicBridge b = INSTANCE;
        // A song requested during the call is intentional: do not treat it
        // as the pre-call music to auto-resume/pause around hangup.
        b.pausedForCall = false;
        String wantTitle = title == null ? "" : title.trim();
        String wantArtist = artist == null ? "" : artist.trim();
        try {
            if (wantTitle.isEmpty()) {
                return new JSONObject().put("ok", false).put("error", "invalid_params")
                        .put("message", "title is required");
            }
            if (!b.ensureDesktop()) {
                return new JSONObject().put("ok", false).put("error", "unavailable")
                        .put("message", "HomeView desktop page did not become ready");
            }
            String requestId = UUID.randomUUID().toString();
            Pending p = new Pending();
            b.pending.put(requestId, p);
            WebView view = b.webViewRef.get();
            final String js = "if(window.HVDesktopHost&&HVDesktopHost.playSong)"
                    + "HVDesktopHost.playSong(" + JSONObject.quote(wantTitle) + ","
                    + JSONObject.quote(wantArtist) + "," + JSONObject.quote(requestId) + ","
                    + (mv ? "true" : "false") + ");"
                    + "else if(window.HomeViewMusic)HomeViewMusic.result(" + JSONObject.quote(requestId)
                    + ",JSON.stringify({ok:false,error:'unavailable',message:'desktop host not ready'}));";
            view.post(() -> view.evaluateJavascript(js, null));
            boolean done = p.latch.await(55, TimeUnit.SECONDS);
            b.pending.remove(requestId);
            if (done && p.result != null && p.result.optBoolean("ok", false)) {
                // v282: Kenny wants the music page on top, above the Muse
                // call page. REORDER_TO_FRONT lifts the existing HomeActivity
                // without finishing MainActivity, so the call keeps running
                // in the background (service/runtime own it, not the UI).
                try { p.result.put("music_front", b.bringMusicToFront()); }
                catch (Throwable ignored) {}
            }
            if (!done || p.result == null) {
                return new JSONObject().put("ok", false).put("error", "timeout")
                        .put("message", "song request timed out; check media.now_playing")
                        .put("requested_title", wantTitle).put("requested_artist", wantArtist);
            }
            return p.result;
        } catch (Throwable e) {
            Log.w(TAG, "playSong failed", e);
            try {
                return new JSONObject().put("ok", false).put("error", "failed")
                        .put("message", String.valueOf(e.getMessage()));
            } catch (Throwable ignored) {
                return new JSONObject();
            }
        }
    }

    /**
     * v283: Hey Muse wake / call start. Pause HomeView music if (and only
     * if) it is playing/loading, remembering to resume after the call.
     * Called by reflection from EchoMuseService.
     */
    public static boolean pauseForCall() {
        MusicBridge b = INSTANCE;
        try {
            if (b.pausedForCall) return true;
            if (b.title.isEmpty() || (!b.playing && !b.loading)) return false;
            if (!b.dispatch("pause")) return false;
            b.pausedForCall = true;
            Log.i(TAG, "music paused for Muse call: " + b.title);
            return true;
        } catch (Throwable e) {
            Log.w(TAG, "pauseForCall failed", e);
            return false;
        }
    }

    /** v283: call ended; resume only music we paused at call start. */
    public static boolean resumeAfterCall() {
        MusicBridge b = INSTANCE;
        try {
            if (!b.pausedForCall) return false;
            b.pausedForCall = false;
            if (b.playing) return false; // already resumed manually
            boolean sent = b.dispatch("play");
            Log.i(TAG, "music resume after Muse call sent=" + sent + ": " + b.title);
            return sent;
        } catch (Throwable e) {
            Log.w(TAG, "resumeAfterCall failed", e);
            return false;
        }
    }

    /** Bring HomeView (music scene) above the Muse call page. */
    public boolean bringMusicToFront() {
        Context ctx = appContext;
        if (ctx == null) return false;
        try {
            Intent intent = new Intent(ctx, HomeActivity.class)
                    .putExtra("homeview_music", true)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                            | Intent.FLAG_ACTIVITY_SINGLE_TOP
                            | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
            ctx.startActivity(intent);
            Log.i(TAG, "music page brought to front");
            return true;
        } catch (Throwable e) {
            Log.w(TAG, "bringMusicToFront failed", e);
            return false;
        }
    }

    private boolean ensureDesktop() throws InterruptedException {
        WebView view = webViewRef == null ? null : webViewRef.get();
        if (view != null && pageReady) return true;
        Context ctx = appContext;
        if (ctx == null) return false;
        Intent intent = new Intent(ctx, HomeActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP
                        | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        ctx.startActivity(intent);
        long deadline = SystemClock.elapsedRealtime() + 15000;
        while (SystemClock.elapsedRealtime() < deadline) {
            view = webViewRef == null ? null : webViewRef.get();
            if (view != null && pageReady) {
                // Desktop host script + music iframe warm-up.
                Thread.sleep(1200);
                return true;
            }
            Thread.sleep(200);
        }
        return false;
    }
}
