package dev.pro8.homeview.direct;

import org.json.JSONObject;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.zip.GZIPInputStream;

/** Bounded HTTPS proxy for LX （洛雪） source scripts running in the music page.
 *  The script's lx.request() calls land here so they are not subject to
 *  WebView CORS. Only public HTTPS hosts are reachable: loopback, private
 *  and link-local addresses are refused, so a source script can never use
 *  this to reach the LAN or the local server itself. */
final class LxProxy {
    private LxProxy() {}

    static JSONObject request(JSONObject data) throws Exception {
        String url = data.optString("url", "");
        URI uri;
        try { uri = new URI(url); } catch (Exception e) { throw new IllegalArgumentException("洛雪请求地址无效"); }
        if (!"https".equalsIgnoreCase(uri.getScheme()) || uri.getHost() == null || uri.getUserInfo() != null)
            throw new IllegalArgumentException("洛雪请求只允许 HTTPS");
        String host = uri.getHost().toLowerCase(Locale.ROOT);
        if (host.equals("localhost") || host.endsWith(".local") || host.endsWith(".lan"))
            throw new IllegalArgumentException("洛雪请求地址不允许");
        for (InetAddress address : InetAddress.getAllByName(host)) {
            if (address.isLoopbackAddress() || address.isSiteLocalAddress() || address.isLinkLocalAddress() || address.isAnyLocalAddress())
                throw new IllegalArgumentException("洛雪请求地址不允许");
        }
        String method = data.optString("method", "GET").toUpperCase(Locale.ROOT);
        if (!method.equals("GET") && !method.equals("POST")) throw new IllegalArgumentException("洛雪请求方法不允许");
        String body = data.isNull("body") ? null : data.optString("body", null);
        if (body != null && body.getBytes(StandardCharsets.UTF_8).length > 256 * 1024)
            throw new IllegalArgumentException("洛雪请求过大");
        int timeout = Math.max(1000, Math.min(20000, data.optInt("timeout", 10000)));

        HttpURLConnection connection = (HttpURLConnection) uri.toURL().openConnection();
        connection.setConnectTimeout(timeout);
        connection.setReadTimeout(timeout);
        connection.setInstanceFollowRedirects(true);
        connection.setRequestMethod(method);
        JSONObject headers = data.optJSONObject("headers");
        boolean hasAgent = false;
        if (headers != null) {
            Iterator<String> keys = headers.keys();
            while (keys.hasNext()) {
                String key = keys.next(), lower = key.toLowerCase(Locale.ROOT);
                if (lower.equals("host") || lower.equals("content-length") || lower.equals("connection")) continue;
                // buvid cookies only ever go to bilibili itself (MV lookup).
                if (lower.equals("cookie") && !host.endsWith(".bilibili.com")) continue;
                if (lower.equals("user-agent")) hasAgent = true;
                connection.setRequestProperty(key, headers.optString(key, ""));
            }
        }
        if (!hasAgent) connection.setRequestProperty("User-Agent", "Mozilla/5.0");
        connection.setRequestProperty("Accept-Encoding", "gzip");
        if (method.equals("POST")) {
            connection.setDoOutput(true);
            byte[] payload = (body == null ? "" : body).getBytes(StandardCharsets.UTF_8);
            connection.setFixedLengthStreamingMode(payload.length);
            try (OutputStream out = connection.getOutputStream()) { out.write(payload); }
        }
        int status = connection.getResponseCode();
        InputStream stream = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
        // Apple Music token scrape reads music.apple.com (~2.4MB) and its
        // JS bundle (~3.4MB); the old 2MB cap killed both before search.
        if (stream != null && "gzip".equalsIgnoreCase(connection.getContentEncoding()))
            stream = new GZIPInputStream(stream);
        byte[] bytes = stream == null ? new byte[0] : NetEaseClient.read(stream, 8 * 1024 * 1024);
        JSONObject responseHeaders = new JSONObject();
        for (Map.Entry<String, List<String>> entry : connection.getHeaderFields().entrySet()) {
            if (entry.getKey() != null && !entry.getValue().isEmpty())
                responseHeaders.put(entry.getKey().toLowerCase(Locale.ROOT), entry.getValue().get(0));
        }
        connection.disconnect();
        return NetEaseClient.obj("status", status, "headers", responseHeaders,
                "body", new String(bytes, StandardCharsets.UTF_8));
    }
}
