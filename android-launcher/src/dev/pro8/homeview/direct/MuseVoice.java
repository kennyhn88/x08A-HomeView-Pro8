package dev.pro8.homeview.direct;

import android.Manifest;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import org.json.JSONObject;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;

/**
 * Muse voice entry (echo-muse integration).
 * v262: every failure is surfaced to the page via note/engineError instead of
 * being swallowed — Kenny tapped 保存并开始配对 on v261 and saw no reaction
 * because BLE/mic runtime permissions were never requested and the pairing
 * error text never reached the page.
 */
final class MuseVoice {
    private static final String PREFS = "muse-voice";
    private static final String KEY_TOKEN = "sdk-token";
    // Engine (GadgetStateStore) only accepts exactly this shape: mgst_ + 43
    // chars = 48 total, last char from a restricted set. A looser check here
    // let a bad paste save to prefs, fail inside the engine, and still open
    // BLE pairing — the Muse app then reports the gadget has no SDK token.
    private static final String TOKEN_RE = "mgst_[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]";
    private final Context context;
    private volatile boolean listening;
    private volatile String lastError = "";
    private volatile String lastNote = "";

    private static volatile boolean crashHandlerInstalled;

    MuseVoice(Context context) {
        this.context = context.getApplicationContext();
        installCrashCapture();
    }

    // Persist any uncaught crash so the Muse page can show it after relaunch
    // instead of the desktop silently 闪退 with no explanation.
    private void installCrashCapture() {
        if (crashHandlerInstalled) return;
        crashHandlerInstalled = true;
        final Thread.UncaughtExceptionHandler prev = Thread.getDefaultUncaughtExceptionHandler();
        final Context ctx = context;
        Thread.setDefaultUncaughtExceptionHandler((thread, error) -> {
            try {
                StringBuilder sb = new StringBuilder();
                sb.append(new java.util.Date()).append(" [").append(thread.getName()).append("] ");
                Throwable t = error;
                for (int depth = 0; t != null && depth < 3; depth++, t = t.getCause()) {
                    sb.append(t.getClass().getName()).append(": ").append(t.getMessage()).append("\n");
                    StackTraceElement[] st = t.getStackTrace();
                    for (int i = 0; i < Math.min(st.length, 8); i++) sb.append("  at ").append(st[i]).append("\n");
                    if (t.getCause() != null) sb.append("Caused by: ");
                }
                ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                        .putString("last-crash", sb.toString()).commit();
            } catch (Throwable ignored) {
            }
            if (prev != null) prev.uncaughtException(thread, error);
        });
    }

    private SharedPreferences prefs() {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    String token() {
        return prefs().getString(KEY_TOKEN, "");
    }

    private boolean tokenValid() {
        return token().matches(TOKEN_RE);
    }

    private String tokenMasked() {
        String t = token();
        if (t.length() < 16) return t.isEmpty() ? "" : "mgst_…（" + t.length() + " 字符）";
        return t.substring(0, 9) + "••••" + t.substring(t.length() - 4)
                + "（" + t.length() + " 字符）";
    }

    private boolean granted(String permission) {
        return context.checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean micGranted() {
        return granted(Manifest.permission.RECORD_AUDIO);
    }

    private boolean btGranted() {
        if (android.os.Build.VERSION.SDK_INT < 31) return true;
        return granted("android.permission.BLUETOOTH_CONNECT")
                && granted("android.permission.BLUETOOTH_ADVERTISE");
    }

    // Phone-test variant (minSdk 30) bundles echo-muse engine; main build does not.
    // Reflection keeps this class compiling on minSdk 26 / API 28 jar.
    private Object runtime() {
        try {
            Class<?> c = Class.forName("jp.nuits.echomuse.service.EchoMuseRuntime");
            return c.getField("INSTANCE").get(null);
        } catch (Throwable e) {
            lastError = "语音引擎未打包进此版本";
            return null;
        }
    }

    private Object call(Object rt, String name, Class<?>[] sig, Object... args) {
        try {
            Method m = rt.getClass().getMethod(name, sig);
            return m.invoke(rt, args);
        } catch (InvocationTargetException e) {
            Throwable cause = e.getCause() == null ? e : e.getCause();
            lastError = name + " 失败：" + cause.getClass().getSimpleName()
                    + (cause.getMessage() == null ? "" : " " + cause.getMessage());
            return null;
        } catch (Throwable e) {
            lastError = name + " 失败：" + e.getClass().getSimpleName()
                    + (e.getMessage() == null ? "" : " " + e.getMessage());
            return null;
        }
    }

    private boolean engineHasToken(Object rt) {
        Object ui = uiState(rt);
        return ui != null && Boolean.TRUE.equals(prop(ui, "getHasSdkToken"));
    }

    // Kotlin Result<Unit> crosses reflection as Unit on success and a
    // kotlin.Result$Failure instance on failure (its toString does not start
    // with "Failure"), so check the class, not the string.
    private String resultFailure(Object result) {
        if (result == null) return null;
        if (!result.getClass().getName().endsWith("Result$Failure")) return null;
        try {
            java.lang.reflect.Field f = result.getClass().getDeclaredField("exception");
            f.setAccessible(true);
            Object ex = f.get(result);
            return ex == null ? "未知错误" : ex.toString();
        } catch (Throwable e) {
            return String.valueOf(result);
        }
    }

    // Last resort: the engine store is filesDir/musegadget/sdk_token. If the
    // reflective write does not take (v265 screenshot: valid 48-char token
    // saved in prefs, engine still reports none, pairing never opens), write
    // the file the engine reads and ask it to refresh from disk.
    private boolean writeTokenFileDirectly(String t) {
        try {
            java.io.File dir = new java.io.File(context.getFilesDir(), "musegadget");
            if (!dir.exists()) dir.mkdirs();
            java.io.File tmp = new java.io.File(dir, "sdk_token.tmp");
            try (java.io.FileOutputStream out = new java.io.FileOutputStream(tmp)) {
                out.write(t.getBytes("UTF-8"));
            }
            java.io.File dest = new java.io.File(dir, "sdk_token");
            if (!tmp.renameTo(dest)) {
                try (java.io.FileOutputStream out = new java.io.FileOutputStream(dest)) {
                    out.write(t.getBytes("UTF-8"));
                }
                tmp.delete();
            }
            return true;
        } catch (Throwable e) {
            lastError = "Token 直写引擎文件失败：" + e;
            return false;
        }
    }

    private boolean ensureEngine() {
        Object rt = runtime();
        if (rt == null) return false;
        call(rt, "initialize", new Class<?>[]{Context.class}, context);
        boolean tokenOk = token().isEmpty();
        String t = token();
        if (!t.isEmpty()) {
            lastError = "";
            if (engineHasToken(rt)) {
                tokenOk = true;
            } else {
                Object result = call(rt, "setSdkToken", new Class<?>[]{String.class}, t);
                String failure = resultFailure(result);
                if (failure != null) lastError = "Token 写入引擎失败：" + failure;
                tokenOk = engineHasToken(rt);
                if (!tokenOk && writeTokenFileDirectly(t)) {
                    call(rt, "refreshStateFromDisk", new Class<?>[]{});
                    tokenOk = engineHasToken(rt);
                    if (tokenOk) lastError = "";
                }
                if (!tokenOk && lastError.isEmpty())
                    lastError = "Token 没写进引擎（引擎报告无 token）";
            }
        }
        // v313 (Kenny, 小精灵 Android 10): opening the Muse page used to
        // start the mic foreground service even unpaired, which spun up
        // the API30-built wakeword native lib on API29 and crashed the
        // desktop. Only run the resident service once paired; BLE
        // pairing works through the runtime alone.
        Object uiNow = uiState(rt);
        boolean pairedNow = uiNow != null && Boolean.TRUE.equals(prop(uiNow, "isPaired"));
        if (micGranted() && pairedNow) {
            try {
                Class<?> svc = Class.forName("jp.nuits.echomuse.service.EchoMuseService");
                android.content.Intent i = new android.content.Intent(context, svc);
                if (android.os.Build.VERSION.SDK_INT >= 26) context.startForegroundService(i);
                else context.startService(i);
            } catch (Throwable e) {
                lastError = "语音服务启动失败：" + e.getClass().getSimpleName()
                        + (e.getMessage() == null ? "" : " " + e.getMessage());
            }
        }
        return tokenOk;
    }

    // Pairing without a token in the engine always ends with the Muse app
    // saying the gadget has no SDK token; refuse to open the window instead.
    private boolean pairingBlockedByToken() {
        if (token().isEmpty()) {
            lastNote = "还没有 SDK token：先在 gadgets.muse.ai/settings/sdk-tokens 生成，填到上面保存。";
            return true;
        }
        if (!tokenValid()) {
            lastNote = "已保存的 token 格式不对（" + tokenMasked()
                    + "，应为 mgst_ 开头共 48 字符）。请重新生成并完整粘贴，再保存。";
            return true;
        }
        return false;
    }

    private Object uiState(Object rt) {
        try {
            Object flow = rt.getClass().getMethod("getState").invoke(rt);
            return flow.getClass().getMethod("getValue").invoke(flow);
        } catch (Throwable e) {
            return null;
        }
    }

    private Object prop(Object o, String getter) {
        if (o == null) return null;
        try {
            return o.getClass().getMethod(getter).invoke(o);
        } catch (Throwable e) {
            return null;
        }
    }

    private String str(Object o, String getter) {
        Object v = prop(o, getter);
        return v == null ? "" : String.valueOf(v);
    }

    private volatile long lastSelfHealMs;

    // The page polls state() every 2s. If a valid token is saved but the
    // engine does not hold it (or pairing never opened), heal it here
    // instead of waiting for another tap — v265 sat at 未写入引擎 with no
    // advertisement, so the Samsung could not find the device at all.
    private void selfHeal() {
        if (!tokenValid() || !btGranted()) return;
        long now = System.currentTimeMillis();
        if (now - lastSelfHealMs < 30000) return;
        Object rt = runtime();
        if (rt == null) return;
        Object ui = uiState(rt);
        boolean paired = ui != null && Boolean.TRUE.equals(prop(ui, "isPaired"));
        boolean windowOpen = ui != null && Boolean.TRUE.equals(prop(ui, "getPairingWindowOpen"));
        if (paired || windowOpen) return;
        lastSelfHealMs = now;
        if (ensureEngine()) {
            call(rt, "startBlePairing", new Class<?>[]{int.class}, 600);
            lastNote = "已自动写入 token 并打开配对窗口，去 Muse 应用 Add Device 里选它。";
        } else if (!lastError.isEmpty()) {
            lastNote = lastError;
        }
    }

    JSONObject state() throws Exception {
        selfHeal();
        JSONObject d = new JSONObject();
        d.put("ok", true);
        d.put("tokenSaved", !token().isEmpty());
        d.put("tokenValid", tokenValid());
        d.put("tokenLength", token().length());
        d.put("tokenMasked", tokenMasked());
        d.put("micGranted", micGranted());
        d.put("btGranted", btGranted());
        d.put("listening", listening);
        Object rt = runtime();
        d.put("engineReady", rt != null);
        Object ui = rt == null ? null : uiState(rt);
        if (ui != null) {
            d.put("bleName", str(ui, "getBleName"));
            d.put("paired", Boolean.TRUE.equals(prop(ui, "isPaired")));
            d.put("pairingWindowOpen", Boolean.TRUE.equals(prop(ui, "getPairingWindowOpen")));
            Object rem = prop(ui, "getPairingRemainingSec");
            d.put("pairingRemainingSec", rem instanceof Number ? ((Number) rem).intValue() : 0);
            d.put("pairingStatusText", str(ui, "getPairingStatusText"));
            d.put("linkConnected", Boolean.TRUE.equals(prop(ui, "getLinkConnected")));
            d.put("linkStatus", str(ui, "getLinkStatusText"));
            d.put("wakeListening", Boolean.TRUE.equals(prop(ui, "getWakeListeningActive")));
            d.put("callPhase", str(ui, "getCallPhase"));
            d.put("transcript", str(ui, "getTranscriptText"));
            d.put("museName", str(ui, "getMuseName"));
            d.put("errorMessage", str(ui, "getErrorMessage"));
            d.put("hasSdkToken", Boolean.TRUE.equals(prop(ui, "getHasSdkToken")));
            d.put("engineTokenMasked", str(ui, "getSdkTokenMasked"));
            d.put("engineTokenFingerprint", str(ui, "getSdkTokenFingerprint"));
        }
        d.put("sdkInt", android.os.Build.VERSION.SDK_INT);
        d.put("wakeSupported", android.os.Build.VERSION.SDK_INT >= 29);
        if (d.optBoolean("paired") && micGranted()) ensureEngine();
        String crash = prefs().getString("last-crash", "");
        if (!crash.isEmpty()) d.put("lastCrash", crash);
        if (!lastError.isEmpty()) d.put("engineError", lastError);
        if (!lastNote.isEmpty()) d.put("note", lastNote);
        d.put("wakeword", "Hey Muse");
        return d;
    }

    private JSONObject pairingNote() throws Exception {
        JSONObject d = state();
        if (!btGranted()) {
            lastNote = "Token 已保存。还差蓝牙权限：点「允许」后会自动开始配对。";
        } else if (d.optBoolean("pairingWindowOpen")) {
            lastNote = "Token 已写入引擎（" + tokenMasked() + "）。配对窗口已打开（" + d.optString("bleName") + "，剩 "
                    + d.optInt("pairingRemainingSec") + " 秒）。去 Muse 应用 Add Device 里选它。";
        } else if (!d.optString("pairingStatusText").isEmpty()) {
            lastNote = "配对没开起来：" + d.optString("pairingStatusText")
                    + (lastError.isEmpty() ? "" : "（" + lastError + "）");
        } else {
            lastNote = "Token 已保存，但配对窗口没打开"
                    + (lastError.isEmpty() ? "，再点一次保存试试。" : "：" + lastError);
        }
        return state();
    }

    JSONObject command(JSONObject data) throws Exception {
        String action = data.optString("action");
        lastError = "";
        if ("save-token".equals(action)) {
            String t = data.optString("token").replaceAll("\\s+", "");
            if (!t.matches(TOKEN_RE))
                throw new IllegalArgumentException("Token 格式不对：应为 mgst_ 开头共 48 个字符，你粘贴的是 "
                        + t.length() + " 个字符。请在 gadgets.muse.ai/settings/sdk-tokens 重新生成并完整复制。");
            prefs().edit().putString(KEY_TOKEN, t).commit();
            if (!ensureEngine())
                throw new IllegalArgumentException(lastError.isEmpty()
                        ? "Token 没写进引擎，请重新保存" : lastError);
            Object rt = runtime();
            if (rt != null && btGranted()) call(rt, "startBlePairing", new Class<?>[]{int.class}, 600);
            return pairingNote();
        } else if ("clear-token".equals(action)) {
            prefs().edit().remove(KEY_TOKEN).commit();
            Object crt = runtime();
            if (crt != null) call(crt, "clearSdkToken", new Class<?>[]{});
            listening = false;
            lastNote = "已清除 token。";
        } else if ("talk-start".equals(action)) {
            if (token().isEmpty()) throw new IllegalArgumentException("尚未保存 token，先完成右侧配对");
            Object trt = runtime();
            Object tui = trt == null ? null : uiState(trt);
            if (tui == null || !Boolean.TRUE.equals(prop(tui, "isPaired"))) {
                lastNote = "还没配对成功，先完成右侧配对再开始对话。";
                return state();
            }
            if (!micGranted()) throw new IllegalArgumentException("还没有麦克风权限，点「允许」后再试");
            listening = true;
            ensureEngine();
            Object rt = runtime();
            if (rt != null) call(rt, "startVoiceCall", new Class<?>[]{});
            lastNote = lastError.isEmpty() ? "正在接通语音…" : lastError;
        } else if ("talk-stop".equals(action)) {
            listening = false;
            Object rt = runtime();
            if (rt != null) call(rt, "hangupCall", new Class<?>[]{String.class}, "user_hangup");
            lastNote = "已结束对话。";
        } else if ("pairing-start".equals(action)) {
            if (pairingBlockedByToken()) return state();
            if (!ensureEngine()) { lastNote = lastError; return state(); }
            Object rt = runtime();
            if (rt != null && btGranted()) call(rt, "startBlePairing", new Class<?>[]{int.class}, 600);
            return pairingNote();
        } else if ("engine-start".equals(action)) {
            if (!token().isEmpty() && pairingBlockedByToken()) return state();
            boolean tokenOk = ensureEngine();
            JSONObject d = state();
            if (!tokenOk && d.optBoolean("tokenSaved")) { lastNote = lastError; return state(); }
            if (d.optBoolean("tokenSaved") && !d.optBoolean("paired")
                    && !d.optBoolean("pairingWindowOpen") && btGranted()) {
                Object rt = runtime();
                if (rt != null) call(rt, "startBlePairing", new Class<?>[]{int.class}, 600);
                return pairingNote();
            }
            if (d.optBoolean("tokenSaved") && !d.optBoolean("paired") && !btGranted()) {
                lastNote = "Token 已保存。还差蓝牙和麦克风权限：点「允许」后会自动开始配对。";
                return state();
            }
        } else {
            throw new IllegalArgumentException("Muse 请求无效");
        }
        return state();
    }
}
