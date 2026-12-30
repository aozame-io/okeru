package io.okeru.app;

import android.content.res.AssetManager;
import android.net.Uri;
import android.util.Log;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONObject;

/** While the app is being made: what the page asks for comes from the Vite of its maker. The finished app has another PageFiles. */
final class PageFiles {
    private static final String SERVER = "http://127.0.0.1:0";
    /** After this the page begins, as in `withScript` of files.ts. What comes later goes on in the same head. */
    private static final Pattern START =
            Pattern.compile("^(?:\\uFEFF|\\s|<!--.*?-->)*(?:<!doctype[^>]*>)?", Pattern.CASE_INSENSITIVE | Pattern.DOTALL);
    private static final String SCRIPT = "<script src=\"/~okeru/page.js\"></script>";

    private final AssetManager assets;

    PageFiles(AssetManager assets, JSONObject types) {
        this.assets = assets;
    }

    WebResourceResponse answer(WebResourceRequest request) {
        Uri address = request.getUrl();
        try {
            if ("/~okeru/page.js".equals(address.getPath())) {
                return new WebResourceResponse("text/javascript", "utf-8", assets.open("page.js"));
            }
            if ("/~okeru/hello".equals(address.getPath())) return say(200, "OK", "");
            String method = request.getMethod();
            if (!method.equals("GET") && !method.equals("HEAD")) {
                String why = "Android does not hand on what the page sends to its own address. Name the full address of your server";
                Log.w("okeru", method + " " + address.getPath() + ": " + why);
                return say(501, "Not Implemented", why);
            }
            return ask(request);
        } catch (IOException error) {
            Log.w("okeru", "the server does not answer", error);
            return say(
                    502, "Bad Gateway", "Your computer does not answer. Run this again there: bunx @okeru/mobile dev android");
        }
    }

    private static WebResourceResponse say(int code, String reason, String text) {
        InputStream bytes = new ByteArrayInputStream(text.getBytes(StandardCharsets.UTF_8));
        return new WebResourceResponse("text/plain", "utf-8", code, reason, new HashMap<>(), bytes);
    }

    private static WebResourceResponse ask(WebResourceRequest request) throws IOException {
        String path = request.getUrl().toString().replaceFirst("^https://[^/]+", "");
        HttpURLConnection server = (HttpURLConnection) new URL(SERVER + path).openConnection();
        server.setRequestMethod(request.getMethod());
        server.setUseCaches(false);
        for (Map.Entry<String, String> one : request.getRequestHeaders().entrySet()) {
            String name = one.getKey().toLowerCase(Locale.ROOT);
            // The web view keeps nothing that could still be right, and what is packed is unpacked here
            if (!name.startsWith("if-") && !name.equals("accept-encoding")) server.setRequestProperty(one.getKey(), one.getValue());
        }
        int code = server.getResponseCode();
        // The web view takes none of these
        if (code < 200 || (code >= 300 && code < 400)) {
            return say(502, "Bad Gateway", "The server answered with " + code);
        }
        InputStream found = code >= 400 ? server.getErrorStream() : server.getInputStream();
        InputStream bytes = found == null ? new ByteArrayInputStream(new byte[0]) : found;
        Map<String, String> headers = new HashMap<>();
        for (Map.Entry<String, List<String>> one : server.getHeaderFields().entrySet()) {
            // The first line of the answer has no name
            String name = one.getKey() == null ? "" : one.getKey().toLowerCase(Locale.ROOT);
            if (name.isEmpty() || name.equals("content-type") || name.equals("transfer-encoding")) continue;
            if (!name.startsWith("content-") || name.equals("content-range")) headers.put(one.getKey(), String.join(", ", one.getValue()));
        }
        String kind = server.getContentType() == null ? "application/octet-stream" : server.getContentType();
        String type = kind.split(";")[0].trim();
        if (type.equals("text/html")) bytes = withScript(bytes);
        String encoding = type.startsWith("text/") || kind.toLowerCase(Locale.ROOT).contains("utf-8") ? "utf-8" : null;
        String reason = server.getResponseMessage();
        return new WebResourceResponse(
                type, encoding, code, reason == null || reason.isEmpty() ? "OK" : reason, headers, bytes);
    }

    private static InputStream withScript(InputStream page) throws IOException {
        ByteArrayOutputStream all = new ByteArrayOutputStream();
        byte[] some = new byte[1 << 14];
        try (page) {
            for (int length = page.read(some); length >= 0; length = page.read(some)) all.write(some, 0, length);
        }
        String html = new String(all.toByteArray(), StandardCharsets.UTF_8);
        Matcher start = START.matcher(html);
        int at = start.find() ? start.end() : 0;
        String whole = html.substring(0, at) + SCRIPT + html.substring(at);
        return new ByteArrayInputStream(whole.getBytes(StandardCharsets.UTF_8));
    }
}
