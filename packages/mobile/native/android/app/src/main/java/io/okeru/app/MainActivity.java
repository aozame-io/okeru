package io.okeru.app;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.Base64;
import android.util.Log;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.GeolocationPermissions;
import android.webkit.JsPromptResult;
import android.webkit.JsResult;
import android.webkit.MimeTypeMap;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Scanner;
import java.util.function.Consumer;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** One web view with the page, and what the page asks the phone for. */
public final class MainActivity extends Activity {
    private static final String HOST = "app.localhost";
    private static final String ORIGIN = "https://" + HOST;
    /** For how long after a touch or a key the page may leave the app for a file, in milliseconds. Browsers take as long. */
    private static final long ACTIVE = 5000;

    private FrameLayout root;
    private WebView web;
    private JSONArray allowed;
    private PageFiles files;
    private WebMessagePort port;
    private long lastUsed = -ACTIVE;
    /** What fills the screen instead of the page, such as a video. */
    private View shown;
    private WebChromeClient.CustomViewCallback hidden;

    /** What waits for an answer of the person, by the number it was asked with. */
    private final Map<Integer, Consumer<Boolean>> asked = new HashMap<>();
    private final Map<Integer, Consumer<Intent>> started = new HashMap<>();
    private int number = 1;
    /** Waits for the link that ends signing in, and is given nothing when the person closed it. */
    private Consumer<Uri> signedIn;

    @Override
    protected void onCreate(Bundle state) {
        // What the web view keeps of itself is not taken back: the page is opened anew
        super.onCreate(null);
        try (InputStream stream = getAssets().open("okeru.json");
                Scanner text = new Scanner(stream, "UTF-8").useDelimiter("\\A")) {
            JSONObject about = new JSONObject(text.next());
            allowed = about.getJSONArray("allow");
            files = new PageFiles(getAssets(), about.getJSONObject("types"));
        } catch (IOException | JSONException error) {
            throw new IllegalStateException("okeru.json cannot be read", error);
        }
        // What an app that was ended in the middle of it has left
        File[] left = getCacheDir().listFiles((folder, name) -> name.startsWith("okeru-save-"));
        if (left != null) for (File one : left) one.delete();
        root = new FrameLayout(this);
        root.setBackgroundColor(getColor(R.color.background));
        root.setOnApplyWindowInsetsListener((view, insets) -> keepFree(insets));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            getWindow().setDecorFitsSystemWindows(false);
        }
        setContentView(root);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0, this::goBack);
        }
        boolean isDebug = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        WebView.setWebContentsDebuggingEnabled(isDebug);
        open();
    }

    /** The page has what the bars of the system, the camera and the keyboard leave free. */
    private WindowInsets keepFree(WindowInsets insets) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return root.onApplyWindowInsets(insets);
        int all = WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime();
        Insets taken = shown == null ? insets.getInsets(all) : Insets.NONE;
        root.setPadding(taken.left, taken.top, taken.right, taken.bottom);
        return WindowInsets.CONSUMED;
    }

    private void open() {
        web = new WebView(this);
        web.setBackgroundColor(Color.TRANSPARENT);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());
        web.setDownloadListener(
                (address, agent, disposition, type, length) -> {
                    if (SystemClock.uptimeMillis() - lastUsed < ACTIVE) openOutside(Uri.parse(address));
                });
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        web.loadUrl(ORIGIN + "/");
    }

    private boolean isOwn(Uri address) {
        return "https".equals(address.getScheme()) && HOST.equals(address.getAuthority());
    }

    private boolean isAllowed(String what) {
        for (int at = 0; at < allowed.length(); at += 1) {
            if (what.equals(allowed.optString(at))) return true;
        }
        return false;
    }

    /** Links to other sites, `mailto:` and `tel:`. */
    private void openOutside(Uri address) {
        Intent intent = new Intent(Intent.ACTION_VIEW, address).addCategory(Intent.CATEGORY_BROWSABLE);
        try {
            startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (ActivityNotFoundException | SecurityException error) {
            Log.w("okeru", "nothing on this phone opens " + address.getScheme() + ":");
        }
    }

    private void goBack() {
        if (shown != null) hidden.onCustomViewHidden();
        else if (web.canGoBack()) web.goBack();
        else moveTaskToBack(true);
    }

    @Override
    public void onUserInteraction() {
        super.onUserInteraction();
        lastUsed = SystemClock.uptimeMillis();
    }

    /** Up to Android 12. */
    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        goBack();
    }

    @Override
    protected void onPause() {
        web.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
    }

    @Override
    protected void onDestroy() {
        root.removeAllViews();
        web.destroy();
        super.onDestroy();
    }

    // What the person is asked

    private void askFor(List<String> permissions, Consumer<Boolean> then) {
        permissions.removeIf(one -> checkSelfPermission(one) == PackageManager.PERMISSION_GRANTED);
        if (permissions.isEmpty()) {
            then.accept(true);
            return;
        }
        number += 1;
        asked.put(number, then);
        requestPermissions(permissions.toArray(new String[0]), number);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        Consumer<Boolean> then = asked.remove(code);
        if (then == null) return;
        boolean isGiven = results.length > 0;
        for (int at = 0; at < results.length; at += 1) {
            // The person may give only roughly where they are
            boolean isExact = Manifest.permission.ACCESS_FINE_LOCATION.equals(permissions[at]);
            if (!isExact && results[at] != PackageManager.PERMISSION_GRANTED) isGiven = false;
        }
        then.accept(isGiven);
    }

    @SuppressWarnings("deprecation")
    private void start(Intent intent, Consumer<Intent> then) {
        number += 1;
        started.put(number, then);
        try {
            startActivityForResult(intent, number);
        } catch (ActivityNotFoundException error) {
            started.remove(number);
            then.accept(null);
        }
    }

    /** The link at the end of signing in, from a browser that does not hand it back itself. */
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent.getData() != null) endSigningIn(intent.getData());
    }

    private void endSigningIn(Uri link) {
        Consumer<Uri> then = signedIn;
        signedIn = null;
        if (then != null) then.accept(link);
    }

    /** `answer` is nothing when the person went back. */
    @Override
    protected void onActivityResult(int code, int result, Intent answer) {
        Consumer<Intent> then = started.remove(code);
        if (then != null) then.accept(result == RESULT_OK ? answer : null);
    }

    // What page.js asks for

    /**
     * Anything in the page can ask for this address, also a page of another site that is shown inside. So the page itself is asked whether
     * it waits (page.ts): one that has its port keeps it.
     */
    private void hello() {
        String waits = "(() => { const waits = globalThis.okeruWaits === true; delete globalThis.okeruWaits; return waits; })()";
        web.evaluateJavascript(waits, answer -> {
            if ("true".equals(answer)) connect();
        });
    }

    /** Only the page itself is given the port, and no page that is shown inside it. */
    private void connect() {
        if (port != null) port.close();
        WebMessagePort[] ports = web.createWebMessageChannel();
        port = ports[0];
        port.setWebMessageCallback(
                new WebMessagePort.WebMessageCallback() {
                    @Override
                    public void onMessage(WebMessagePort from, WebMessage message) {
                        try {
                            hear(from, new JSONObject(message.getData()));
                        } catch (JSONException error) {
                            Log.w("okeru", "the page said what is not understood", error);
                        }
                    }
                });
        web.postWebMessage(new WebMessage("okeru", new WebMessagePort[] {ports[1]}), Uri.parse(ORIGIN));
    }

    private void hear(WebMessagePort from, JSONObject said) throws JSONException {
        int id = said.getInt("id");
        switch (said.getString("name")) {
            case "part" -> reply(from, id, add(part(said), said.getString("data")));
            case "save" -> save(from, id, said);
            case "share" -> {
                Intent intent = new Intent(Intent.ACTION_SEND).setType("text/plain");
                intent.putExtra(Intent.EXTRA_TEXT, said.getString("text"));
                if (said.has("title")) intent.putExtra(Intent.EXTRA_SUBJECT, said.getString("title"));
                startActivity(Intent.createChooser(intent, null));
                reply(from, id, true);
            }
            case "awake" -> {
                int flag = WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON;
                if (said.getBoolean("on")) getWindow().addFlags(flag);
                else getWindow().clearFlags(flag);
                reply(from, id, true);
            }
            case "signIn" -> signIn(from, id, said);
            default -> reply(from, id, false);
        }
    }

    /** Shows the page of a service over the app, in the browser of the person, where they may be signed in already. */
    private void signIn(WebMessagePort from, int id, JSONObject said) throws JSONException {
        String scheme = said.getString("scheme");
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(said.getString("address")));
        // Chrome from 137 on hands the link back itself (Auth Tab). To others it is a Custom Tab, and the link opens the app
        Bundle session = new Bundle();
        session.putBinder("android.support.customtabs.extra.SESSION", null);
        intent.putExtras(session);
        intent.putExtra("androidx.browser.auth.extra.LAUNCH_AUTH_TAB", true);
        intent.putExtra("androidx.browser.auth.extra.REDIRECT_SCHEME", scheme);
        // Always a browser. The app of the service would open its own addresses otherwise, and nothing leads back from there
        Uri any = Uri.fromParts("https", "", null);
        intent.setSelector(new Intent(Intent.ACTION_VIEW, any).addCategory(Intent.CATEGORY_BROWSABLE));
        endSigningIn(null);
        Consumer<Uri> then = link -> reply(from, id, link != null && scheme.equalsIgnoreCase(link.getScheme()) ? link.toString() : false);
        signedIn = then;
        start(intent, answer -> {
            Uri link = answer == null ? null : answer.getData();
            if (link != null) endSigningIn(link);
            // A Custom Tab says that it was closed also when a link has just opened the app, which comes a moment later
            else root.postDelayed(() -> { if (signedIn == then) endSigningIn(null); }, 1000);
        });
    }

    /** Where a file waits until the page has given all of it, and the person has said where to. */
    private File part(JSONObject said) throws JSONException {
        return new File(getCacheDir(), "okeru-save-" + said.getLong("of"));
    }

    private boolean add(File part, String data) {
        try (OutputStream into = new FileOutputStream(part, true)) {
            into.write(Base64.decode(data, Base64.DEFAULT));
            return true;
        } catch (IOException error) {
            Log.w("okeru", "the file was not saved", error);
            part.delete();
            return false;
        }
    }

    private void save(WebMessagePort from, int id, JSONObject said) throws JSONException {
        File part = part(said);
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(said.getString("type")).putExtra(Intent.EXTRA_TITLE, said.getString("file"));
        start(intent, answer -> {
            Uri to = answer == null ? null : answer.getData();
            // A large file takes a while, and the page must not stand still for it
            new Thread(() -> {
                        boolean isSaved = to != null && copy(part, to);
                        part.delete();
                        runOnUiThread(() -> reply(from, id, isSaved));
                    })
                    .start();
        });
    }

    private boolean copy(File part, Uri to) {
        // A file with nothing in it had no part
        try (OutputStream into = getContentResolver().openOutputStream(to, "wt");
                InputStream bytes = part.exists() ? new FileInputStream(part) : new ByteArrayInputStream(new byte[0])) {
            byte[] some = new byte[1 << 16];
            for (int length = bytes.read(some); length >= 0; length = bytes.read(some)) into.write(some, 0, length);
            return true;
        } catch (IOException error) {
            Log.w("okeru", "the file was not saved", error);
            return false;
        }
    }

    private void reply(WebMessagePort to, int id, Object done) {
        try {
            to.postMessage(new WebMessage(new JSONObject(Map.of("id", id, "done", done)).toString()));
        } catch (IllegalStateException error) {
            // The page that asked is gone
        }
    }

    private final class Client extends WebViewClient {
        /** Not on the thread that the views are on. */
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            if (!isOwn(request.getUrl())) return null;
            if ("/~okeru/hello".equals(request.getUrl().getPath())) runOnUiThread(MainActivity.this::hello);
            return files.answer(request);
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri address = request.getUrl();
            if (isOwn(address) || !request.isForMainFrame()) return false;
            openOutside(address);
            return true;
        }

        /** The phone ran out of memory, or the page broke its web view. Without this, the whole app would end. */
        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            root.removeView(view);
            view.destroy();
            port = null;
            open();
            return true;
        }
    }

    private final class Chrome extends WebChromeClient {
        @Override
        public boolean onJsAlert(WebView view, String address, String message, JsResult result) {
            say(message, result).show();
            return true;
        }

        @Override
        public boolean onJsConfirm(WebView view, String address, String message, JsResult result) {
            say(message, result).setNegativeButton(android.R.string.cancel, (dialog, which) -> result.cancel()).show();
            return true;
        }

        @Override
        public boolean onJsPrompt(WebView view, String address, String message, String first, JsPromptResult result) {
            EditText field = new EditText(MainActivity.this);
            field.setText(first);
            say(message, result)
                    .setView(field)
                    .setPositiveButton(
                            android.R.string.ok, (dialog, which) -> result.confirm(field.getText().toString()))
                    .setNegativeButton(android.R.string.cancel, (dialog, which) -> result.cancel())
                    .show();
            return true;
        }

        private AlertDialog.Builder say(String message, JsResult result) {
            return new AlertDialog.Builder(MainActivity.this)
                    .setMessage(message)
                    .setPositiveButton(android.R.string.ok, (dialog, which) -> result.confirm())
                    .setOnCancelListener(dialog -> result.cancel());
        }

        @Override
        public void onPermissionRequest(PermissionRequest request) {
            List<String> needed = new ArrayList<>();
            List<String> given = new ArrayList<>();
            for (String one : request.getResources()) {
                if (one.equals(PermissionRequest.RESOURCE_VIDEO_CAPTURE) && isAllowed("camera")) {
                    needed.add(Manifest.permission.CAMERA);
                    given.add(one);
                }
                if (one.equals(PermissionRequest.RESOURCE_AUDIO_CAPTURE) && isAllowed("microphone")) {
                    needed.add(Manifest.permission.RECORD_AUDIO);
                    given.add(one);
                }
            }
            if (given.size() < request.getResources().length || !isOwn(request.getOrigin())) {
                request.deny();
                return;
            }
            askFor(
                    needed,
                    isGiven -> {
                        if (isGiven) request.grant(given.toArray(new String[0]));
                        else request.deny();
                    });
        }

        @Override
        public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
            if (!isAllowed("location") || !isOwn(Uri.parse(origin))) {
                callback.invoke(origin, false, false);
                return;
            }
            List<String> needed = new ArrayList<>();
            if (checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
                needed.add(Manifest.permission.ACCESS_COARSE_LOCATION);
                needed.add(Manifest.permission.ACCESS_FINE_LOCATION);
            }
            askFor(needed, isGiven -> callback.invoke(origin, isGiven, false));
        }

        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> chosen, FileChooserParams wanted) {
            List<String> types = new ArrayList<>();
            for (String one : wanted.getAcceptTypes()) {
                String type = one.startsWith(".")
                        ? MimeTypeMap.getSingleton().getMimeTypeFromExtension(one.substring(1).toLowerCase(Locale.ROOT))
                        : one;
                // A kind that the phone does not know would leave nothing to choose
                if (type == null) types.add("*/*");
                else if (!type.isEmpty()) types.add(type);
            }
            Intent intent = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType(types.size() == 1 ? types.get(0) : "*/*");
            if (types.size() > 1) intent.putExtra(Intent.EXTRA_MIME_TYPES, types.toArray(new String[0]));
            boolean isMany = wanted.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE;
            intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, isMany);
            start(intent, answer -> chosen.onReceiveValue(answer == null ? null : filesIn(answer)));
            return true;
        }

        private Uri[] filesIn(Intent answer) {
            ClipData many = answer.getClipData();
            if (many == null) return answer.getData() == null ? null : new Uri[] {answer.getData()};
            Uri[] all = new Uri[many.getItemCount()];
            for (int at = 0; at < all.length; at += 1) all[at] = many.getItemAt(at).getUri();
            return all;
        }

        @Override
        public void onShowCustomView(View view, CustomViewCallback callback) {
            shown = view;
            hidden = callback;
            root.addView(view, new FrameLayout.LayoutParams(-1, -1));
            showBars(false);
        }

        @Override
        public void onHideCustomView() {
            root.removeView(shown);
            shown = null;
            showBars(true);
        }

        @SuppressWarnings("deprecation")
        private void showBars(boolean isShown) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
                int hide = View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY;
                int always = root.getSystemUiVisibility();
                root.setSystemUiVisibility(isShown ? always & ~hide : always | hide);
                return;
            }
            WindowInsetsController bars = getWindow().getInsetsController();
            bars.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            if (isShown) bars.show(WindowInsets.Type.systemBars());
            else bars.hide(WindowInsets.Type.systemBars());
            root.requestApplyInsets();
        }
    }
}
