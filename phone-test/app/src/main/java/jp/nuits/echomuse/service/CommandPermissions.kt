package jp.nuits.echomuse.service

import jp.nuits.muse.protocol.CommandFailure
import org.json.JSONObject

// Only the resumed activity can open Settings. Only the main thread changes the pending command.
internal class CommandPermissions {
    companion object {
        const val REQUIRED = "permission_required"
        const val PENDING = "permission_pending"
        private const val MAX_WAIT_MS = 120_000L

        fun missingAccess() = CommandFailure(REQUIRED, "Permission required")
        fun pendingError() = CommandFailure(PENDING, "Return to Muse after granting access. Do not retry.")
    }

    class Pending(val name: String, val percent: Int?, val ownerKey: String, val started: Long) {
        val brightness get() = name == "display.set_brightness"
        fun expired(now: Long) = now - started >= MAX_WAIT_MS

        fun retry(now: Long, execute: (String, JSONObject, String) -> JSONObject): String {
            if (expired(now)) return "已超时，操作已取消"
            val params = JSONObject()
            if (brightness) params.put("percent", percent)
            val payload = try {
                execute(name, params, ownerKey)
            } catch (e: CommandFailure) {
                return when (e.code) {
                    REQUIRED -> "未获许可，操作已取消"
                    "unpaired" -> "配对已变化，操作已取消"
                    "no_active_media_session" -> "没有可控制的音乐应用"
                    else -> "操作失败，请重试"
                }
            } catch (_: RuntimeException) {
                return "操作失败，请重试"
            }
            if (payload.optString("result") == "already in requested state") {
                return if (name == "media.play") "已经在播放" else "已经暂停"
            }
            return when (name) {
                "display.set_brightness" -> "屏幕亮度已设置为 ${percent}% "
                "media.now_playing" -> listOf(payload.optString("title"), payload.optString("artist"))
                    .filter { it.isNotBlank() }.joinToString("  /  ").ifEmpty { "没有歌曲和歌手信息" }
                "media.play" -> "已请求播放"
                "media.pause" -> "已请求暂停"
                "media.next" -> "已请求下一首"
                "media.previous" -> "已请求上一首"
                else -> error("Unexpected command: $name")
            }
        }
    }

    var openSettings: ((Pending) -> Boolean)? = null
    @Volatile private var pending: Pending? = null

    fun isPending(name: String, ownerKey: String, now: Long): Boolean =
        pending?.let { it.ownerKey == ownerKey && it.name == name && !it.expired(now) } == true

    fun request(name: String, params: JSONObject, ownerKey: String, now: Long): CommandFailure {
        if (pending?.let { it.ownerKey == ownerKey && !it.expired(now) } == true) return pendingError()
        val percent = if (name == "display.set_brightness") params.getInt("percent") else null
        val command = Pending(name, percent, ownerKey, now)
        val access = if (command.brightness) "Modify system settings" else "Notification access"
        val open = openSettings ?: return CommandFailure("unavailable", "Open Muse on the device and ask again. $access is required.")
        if (!open(command)) return CommandFailure("unavailable", "Could not open Android Settings. $access is required for Muse.")
        pending = command
        return CommandFailure(
            REQUIRED,
            "$access settings opened. Ask the user to allow Muse and return within two minutes. The device will retry once. Do not repeat the command.",
        )
    }

    fun takeOnReturn(): Pending? = pending.also { pending = null }
}
