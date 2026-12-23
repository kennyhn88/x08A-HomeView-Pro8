package dev.pro8.homeview.direct;

import android.content.Context;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.List;

/**
 * v284: Muse voice control of the family devices (Mi Home via the built-in
 * service, or Home Assistant). Reuses LocalFamily exactly as the family page
 * does: same provider choice, same HA OAuth account, same control whitelist
 * (HAControl). The echo-muse device commands call this by reflection
 * (Kotlin compiles before this Java tree, same pattern as MusicBridge).
 * Nothing is configured here; when no provider is chosen or HA is not
 * logged in, callers get a clear not_configured error instead of a crash.
 */
public final class HomeBridge {
    private HomeBridge() {}

    /** command: home.status | home.list_devices | home.control */
    public static JSONObject handle(Context context, String command, JSONObject params) {
        try {
            Context ctx = context.getApplicationContext();
            String provider = ctx.getSharedPreferences("homeview_family", 0).getString("provider", "");
            LocalFamily family = new LocalFamily(ctx, new HomeAssistantClient(ctx));
            try {
                if ("home.status".equals(command)) return status(family, provider);
                if (provider.isEmpty()) return error("not_configured",
                        "家庭来源未设置：请先在 HomeView 家庭页选择米家或 Home Assistant 并完成登录");
                if ("home.list_devices".equals(command)) return list(family, provider);
                if ("home.control".equals(command)) return control(family, provider, params == null ? new JSONObject() : params);
                return error("unsupported", "unknown command: " + command);
            } finally {
                family.close();
            }
        } catch (Exception e) {
            String msg = e.getMessage() == null ? "家庭控制失败" : e.getMessage();
            if (msg.contains("登录") || msg.contains("设置") || msg.contains("授权") || msg.contains("不可用"))
                return error("not_configured", msg);
            return error("failed", msg);
        }
    }

    private static JSONObject status(LocalFamily family, String provider) throws Exception {
        JSONObject s = family.status();
        return new JSONObject()
                .put("ok", true)
                .put("provider", provider)
                .put("configured", s.optBoolean("configured"))
                .put("authorized", s.optBoolean("authorized"))
                .put("mijia_available", s.optBoolean("mijia_available"))
                .put("home_name", s.optString("home_name"));
    }

    private static JSONObject list(LocalFamily family, String provider) throws Exception {
        JSONArray items = family.entities().optJSONArray("items");
        JSONArray out = new JSONArray();
        if (items != null) {
            for (int i = 0; i < items.length() && out.length() < 200; i++) {
                out.put(summarize(items.optJSONObject(i)));
            }
        }
        return new JSONObject().put("ok", true).put("provider", provider)
                .put("count", out.length()).put("devices", out);
    }

    private static JSONObject summarize(JSONObject e) throws Exception {
        JSONObject a = e == null ? null : e.optJSONObject("attributes");
        String id = e == null ? "" : e.optString("entity_id");
        JSONObject o = new JSONObject()
                .put("entity_id", id)
                .put("name", a == null ? id : a.optString("friendly_name", id))
                .put("domain", id.contains(".") ? id.substring(0, id.indexOf('.')) : "")
                .put("state", e == null ? "" : e.optString("state"));
        if (a != null) {
            if (a.has("brightness") && !a.isNull("brightness"))
                o.put("brightness_pct", Math.round(a.optDouble("brightness") * 100.0 / 255.0));
            if (a.has("current_temperature") && !a.isNull("current_temperature"))
                o.put("current_temperature", a.optDouble("current_temperature"));
            if (a.has("temperature") && !a.isNull("temperature"))
                o.put("target_temperature", a.optDouble("temperature"));
            if (a.has("unit_of_measurement"))
                o.put("unit", a.optString("unit_of_measurement"));
            if (a.has("hvac_modes")) o.put("hvac_modes", a.optJSONArray("hvac_modes"));
        }
        return o;
    }

    private static JSONObject control(LocalFamily family, String provider, JSONObject params) throws Exception {
        String action = params.optString("action", "").trim();
        if (action.isEmpty()) return error("invalid_params", "action is required");
        JSONArray items = family.entities().optJSONArray("items");
        if (items == null || items.length() == 0)
            return error("not_configured", "没有读到家庭设备：请确认家庭页已登录并能看到设备");

        JSONObject target = resolve(items, params.optString("entity_id", "").trim(),
                params.optString("name", "").trim());
        if (target == null) return error("not_found", "没找到这个设备，先用 home.list_devices 看设备名");
        if (target.has("__ambiguous")) return error("ambiguous",
                "有多个设备名字相近：" + target.optString("__ambiguous") + "，请说全名或用 entity_id");

        String id = target.optString("entity_id");
        String state = target.optString("state");
        String domain = id.contains(".") ? id.substring(0, id.indexOf('.')) : "";
        JSONObject body = new JSONObject().put("provider", provider).put("entity_id", id);

        // Normalize turn_on/turn_off: HA whitelist only takes toggle (scene
        // takes turn_on); built-in Mi Home takes turn_on/turn_off directly.
        String send = action;
        if ("turn_on".equals(action) || "turn_off".equals(action)) {
            boolean wantOn = "turn_on".equals(action);
            boolean isOn = "climate".equals(domain) ? !"off".equals(state) : "on".equals(state);
            if (!"scene".equals(domain) && isOn == wantOn && !"unavailable".equals(state)) {
                return ok(target, action, true);
            }
            if ("ha".equals(provider) && !"scene".equals(domain)) send = "toggle";
        }
        body.put("action", send);

        Object value = params.opt("value");
        if ("set_brightness".equals(action)) {
            Double v = number(value);
            if (v == null) return error("invalid_params", "set_brightness needs numeric value 0-100");
            body.put("brightness", v);
        } else if ("set_temperature".equals(action)) {
            Double v = number(value);
            if (v == null) return error("invalid_params", "set_temperature needs numeric value");
            body.put("temperature", v);
        } else if ("set_color_temp".equals(action)) {
            Double v = number(value);
            if (v == null) return error("invalid_params", "set_color_temp needs numeric value (kelvin)");
            body.put("kelvin", v);
        } else if ("set_hvac_mode".equals(action)) {
            String mode = params.optString("hvac_mode", "").trim();
            if (mode.isEmpty() && value instanceof String) mode = ((String) value).trim();
            if (mode.isEmpty()) return error("invalid_params", "set_hvac_mode needs hvac_mode e.g. cool/heat/off");
            body.put("hvac_mode", mode);
        } else if (!"turn_on".equals(action) && !"turn_off".equals(action) && !"toggle".equals(action)) {
            return error("invalid_params", "unsupported action: " + action);
        }

        family.control(body);
        return ok(target, action, false);
    }

    private static JSONObject ok(JSONObject target, String action, boolean unchanged) throws Exception {
        JSONObject a = target.optJSONObject("attributes");
        return new JSONObject().put("ok", true)
                .put("entity_id", target.optString("entity_id"))
                .put("name", a == null ? target.optString("entity_id") : a.optString("friendly_name"))
                .put("action", action)
                .put("unchanged", unchanged);
    }

    /** Exact entity_id, else exact friendly name, else unique substring match. */
    private static JSONObject resolve(JSONArray items, String entityId, String name) {
        if (!entityId.isEmpty()) {
            for (int i = 0; i < items.length(); i++) {
                JSONObject e = items.optJSONObject(i);
                if (e != null && entityId.equals(e.optString("entity_id"))) return e;
            }
            return null;
        }
        if (name.isEmpty()) return null;
        List<JSONObject> partial = new ArrayList<>();
        for (int i = 0; i < items.length(); i++) {
            JSONObject e = items.optJSONObject(i);
            if (e == null) continue;
            JSONObject a = e.optJSONObject("attributes");
            String friendly = a == null ? "" : a.optString("friendly_name");
            if (name.equals(friendly)) return e;
            if (!friendly.isEmpty() && friendly.contains(name)) partial.add(e);
        }
        if (partial.size() == 1) return partial.get(0);
        if (partial.size() > 1) {
            StringBuilder names = new StringBuilder();
            for (JSONObject e : partial) {
                JSONObject a = e.optJSONObject("attributes");
                if (names.length() > 0) names.append("、");
                names.append(a == null ? e.optString("entity_id") : a.optString("friendly_name"));
            }
            try { return new JSONObject().put("__ambiguous", names.toString()); }
            catch (Exception ignored) { return null; }
        }
        return null;
    }

    private static Double number(Object value) {
        if (value instanceof Number) return ((Number) value).doubleValue();
        if (value instanceof String) {
            try { return Double.parseDouble(((String) value).trim()); } catch (Exception ignored) {}
        }
        return null;
    }

    private static JSONObject error(String code, String message) {
        try { return new JSONObject().put("ok", false).put("error", code).put("message", message); }
        catch (Exception e) { return new JSONObject(); }
    }
}
