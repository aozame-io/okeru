package io.okeru.app;

import android.content.res.AssetManager;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import java.io.ByteArrayInputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.json.JSONObject;

/** The built web app, as the page asks for it. The same rules are in PageFiles.swift, and in the window for computers. */
final class PageFiles {
    private final AssetManager assets;
    private final JSONObject types;

    PageFiles(AssetManager assets, JSONObject types) {
        this.assets = assets;
        this.types = types;
    }

    private static final class Found {
        final String path;
        final InputStream stream;

        Found(String path, InputStream stream) {
            this.path = path;
            this.stream = stream;
        }
    }

    WebResourceResponse answer(WebResourceRequest request) {
        Map<String, String> headers = new HashMap<>();
        Found found = find(request.getUrl());
        if (found == null) {
            InputStream nothing = new ByteArrayInputStream(new byte[0]);
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", headers, nothing);
        }
        String ending = found.path.substring(found.path.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
        String type = types.optString(ending, "application/octet-stream");
        String encoding = type.startsWith("text/") ? "utf-8" : null;
        headers.put("Accept-Ranges", "bytes");
        headers.put("Cache-Control", "no-cache");
        try {
            long whole = found.stream.available();
            long[] part = partOf(rangeOf(request.getRequestHeaders()), whole);
            if (part == null) {
                return new WebResourceResponse(type, encoding, 200, "OK", headers, found.stream);
            }
            if (part[0] >= part[1]) {
                headers.put("Content-Range", "bytes */" + whole);
                InputStream nothing = new ByteArrayInputStream(new byte[0]);
                return new WebResourceResponse(type, encoding, 416, "Range Not Satisfiable", headers, nothing);
            }
            headers.put("Content-Range", "bytes " + part[0] + "-" + (part[1] - 1) + "/" + whole);
            // The web view itself goes forward to where the part begins
            InputStream until = new Until(found.stream, part[1]);
            return new WebResourceResponse(type, encoding, 206, "Partial Content", headers, until);
        } catch (IOException error) {
            return null;
        }
    }

    private Found find(Uri address) {
        String path = address.getPath();
        String name = path == null ? "" : path.replaceAll("^/+", "");
        if (name.equals("~okeru/page.js")) return open("page.js");
        List<String> parts = Arrays.asList(name.split("/"));
        if (parts.contains("..") || parts.contains(".")) return null;
        String file = "page/" + name;
        if (name.isEmpty() || name.endsWith("/")) return open(file + "index.html");
        // As hosts of web pages do it: `about` is `about.html` or `about/index.html`, and an app that has its addresses only in
        // its own code (`/items/3`) begins with its first page. A file that is missing stays missing
        Found found = open(file);
        if (found == null) found = open(file + "/index.html");
        if (found != null || name.substring(name.lastIndexOf('/') + 1).contains(".")) return found;
        found = open(file + ".html");
        return found == null ? open("page/index.html") : found;
    }

    private Found open(String path) {
        try {
            return new Found(path, assets.open(path));
        } catch (IOException error) {
            return null;
        }
    }

    /** The name comes as the page has written it: `fetch()` may say `range`, a video says `Range`. */
    private static String rangeOf(Map<String, String> headers) {
        for (Map.Entry<String, String> one : headers.entrySet()) {
            if (one.getKey().equalsIgnoreCase("Range")) return one.getValue();
        }
        return null;
    }

    /** `bytes=0-99`, `bytes=100-` or `bytes=-50`, as where it begins and ends. Nothing for what is to be answered with the whole file. */
    private static long[] partOf(String range, long whole) {
        if (range == null || !range.matches("bytes=(\\d{1,18}-\\d{0,18}|-\\d{1,18})")) return null;
        String[] ends = range.substring("bytes=".length()).split("-", 2);
        if (ends[0].isEmpty()) return new long[] {Math.max(0, whole - Long.parseLong(ends[1])), whole};
        long last = ends[1].isEmpty() ? whole : Math.min(whole, Long.parseLong(ends[1]) + 1);
        return new long[] {Long.parseLong(ends[0]), last};
    }

    /** Ends before the file does. */
    private static final class Until extends FilterInputStream {
        private long left;

        Until(InputStream stream, long end) {
            super(stream);
            left = end;
        }

        @Override
        public int read() throws IOException {
            if (left <= 0) return -1;
            int one = in.read();
            if (one >= 0) left -= 1;
            return one;
        }

        @Override
        public int read(byte[] into, int from, int length) throws IOException {
            if (length == 0) return 0;
            if (left <= 0) return -1;
            int count = in.read(into, from, (int) Math.min(length, left));
            if (count > 0) left -= count;
            return count;
        }

        @Override
        public long skip(long count) throws IOException {
            long skipped = in.skip(Math.min(count, left));
            left -= skipped;
            return skipped;
        }

        @Override
        public int available() throws IOException {
            return (int) Math.min(in.available(), left);
        }
    }
}
