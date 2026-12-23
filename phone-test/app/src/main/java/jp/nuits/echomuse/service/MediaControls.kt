package jp.nuits.echomuse.service

import android.app.NotificationManager
import android.content.ComponentName
import android.content.Context
import android.media.MediaMetadata
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.service.notification.NotificationListenerService
import jp.nuits.muse.protocol.CommandFailure
import org.json.JSONObject

// Android grants session access to enabled notification listeners. No notification callbacks are needed.
class MediaAccessService : NotificationListenerService()

internal object MediaControls {
    val descriptions = mapOf(
        "media.play" to "Play or resume the active Android media player.",
        "media.pause" to "Pause the active Android media player.",
        "media.next" to "Skip to the next track in the active player.",
        "media.previous" to "Skip to the previous track in the active player.",
        "media.now_playing" to "Get playback state, track title and artist from the active player when available.",
    )

    fun hasAccess(context: Context): Boolean =
        context.getSystemService(NotificationManager::class.java)
            ?.isNotificationListenerAccessGranted(ComponentName(context, MediaAccessService::class.java)) == true

    // v280: HomeView's own music player (WebView) registers a MediaSession
    // via MusicBridge in this same process; control it directly first so
    // media.* works without notification-listener access. Reflection because
    // the launcher Java tree compiles after this Kotlin tree.
    fun homeView(name: String): JSONObject? = try {
        val cls = Class.forName("dev.pro8.homeview.direct.MusicBridge")
        cls.getMethod("handle", String::class.java).invoke(null, name) as? JSONObject
    } catch (_: Throwable) {
        null
    }

    fun playSong(context: Context, title: String, artist: String, mv: Boolean = false): JSONObject {
        val cls = try {
            Class.forName("dev.pro8.homeview.direct.MusicBridge")
        } catch (_: Throwable) {
            throw CommandFailure("unavailable", "HomeView music bridge not in this build")
        }
        try {
            cls.getMethod("initContext", Context::class.java).invoke(null, context)
        } catch (_: Throwable) {
        }
        val result = cls.getMethod("playSong", String::class.java, String::class.java, Boolean::class.javaPrimitiveType)
            .invoke(null, title, artist, mv) as? JSONObject
            ?: throw CommandFailure("failed", "song request returned no result")
        if (!result.optBoolean("ok", false)) {
            throw CommandFailure(
                result.optString("error", "failed").ifBlank { "failed" },
                result.optString("message", "song request failed"),
            )
        }
        return result
    }

    // v284: family devices (Mi Home built-in service or Home Assistant)
    // via HomeBridge, reusing the family page's provider/login/control
    // whitelist. Reflection for the same compile-order reason as above.
    fun home(context: Context, name: String, params: JSONObject): JSONObject {
        val cls = try {
            Class.forName("dev.pro8.homeview.direct.HomeBridge")
        } catch (_: Throwable) {
            throw CommandFailure("unavailable", "HomeView home bridge not in this build")
        }
        val result = try {
            cls.getMethod("handle", Context::class.java, String::class.java, JSONObject::class.java)
                .invoke(null, context, name, params) as? JSONObject
        } catch (e: java.lang.reflect.InvocationTargetException) {
            throw CommandFailure("failed", e.targetException?.message ?: "home control failed")
        } ?: throw CommandFailure("failed", "home control returned no result")
        if (!result.optBoolean("ok", false)) {
            throw CommandFailure(
                result.optString("error", "failed").ifBlank { "failed" },
                result.optString("message", "home control failed"),
            )
        }
        return result
    }

    fun execute(context: Context, name: String): JSONObject {
        homeView(name)?.let { return it }
        val manager = context.getSystemService(MediaSessionManager::class.java)
            ?: throw CommandFailure("unavailable", "media service unavailable")
        val controller = try {
            manager.getActiveSessions(ComponentName(context, MediaAccessService::class.java)).firstOrNull()
        } catch (_: SecurityException) {
            throw CommandFailure(CommandPermissions.REQUIRED, "Allow notification access for Muse in Android Settings")
        } ?: throw CommandFailure("no_active_media_session", "no active media session")
        val state = controller.playbackState
        val payload = JSONObject().put("package", controller.packageName)
        if (name == "media.now_playing") {
            val metadata = controller.metadata
            val status = when (state?.state) {
                PlaybackState.STATE_PLAYING -> "playing"
                PlaybackState.STATE_PAUSED -> "paused"
                PlaybackState.STATE_STOPPED -> "stopped"
                PlaybackState.STATE_BUFFERING -> "buffering"
                PlaybackState.STATE_ERROR -> "error"
                else -> "unknown"
            }
            return payload.put("state", status)
                .put("title", metadata?.getString(MediaMetadata.METADATA_KEY_TITLE))
                .put("artist", metadata?.getString(MediaMetadata.METADATA_KEY_ARTIST))
        }
        if (state == null) throw CommandFailure("unavailable", "playback state unavailable")
        if ((name == "media.play" && state.state == PlaybackState.STATE_PLAYING) ||
            (name == "media.pause" && state.state == PlaybackState.STATE_PAUSED)
        ) return payload.put("result", "already in requested state")
        val action = when (name) {
            "media.play" -> PlaybackState.ACTION_PLAY
            "media.pause" -> PlaybackState.ACTION_PAUSE
            "media.next" -> PlaybackState.ACTION_SKIP_TO_NEXT
            "media.previous" -> PlaybackState.ACTION_SKIP_TO_PREVIOUS
            else -> throw CommandFailure("unsupported", "unknown media command")
        }
        if (state.actions and action == 0L) throw CommandFailure("unsupported", "player does not support $name")
        val controls = controller.transportControls
        when (action) {
            PlaybackState.ACTION_PLAY -> controls.play()
            PlaybackState.ACTION_PAUSE -> controls.pause()
            PlaybackState.ACTION_SKIP_TO_NEXT -> controls.skipToNext()
            PlaybackState.ACTION_SKIP_TO_PREVIOUS -> controls.skipToPrevious()
        }
        return payload.put("result", "sent")
    }
}
