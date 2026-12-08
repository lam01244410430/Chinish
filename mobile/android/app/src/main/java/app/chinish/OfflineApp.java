package app.chinish;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.webkit.WebViewAssetLoader;
import com.getcapacitor.PluginCall;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONObject;

final class OfflineApp {
    private static final String ENTRY = "https://appassets.androidplatform.net/assets/public/index.html";
    private static final String RETRY = "chinish-retry://reload";
    private static final Pattern SESSION_COOKIE = Pattern.compile(
        "(?:^|;\\s*)((?:__Secure-)?authjs\\.session-token(?:\\.\\d+)?=[^;\\s]+)");
    private final MainActivity activity;
    private final WebView page;
    private final OfflineDictionary dictionary;
    private final URL reviewEndpoint;
    private final SharedPreferences reviewSession;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private Runnable finishSignOutPreparation;
    private final ExecutorService network = Executors.newSingleThreadExecutor();
    private boolean destroyed;

    OfflineApp(MainActivity activity, WebView onlinePage, String serverUrl) {
        this.activity = activity;
        reviewSession = activity.getSharedPreferences("offline-review-session", Context.MODE_PRIVATE);
        this.dictionary = new OfflineDictionary(activity);
        try {
            reviewEndpoint = new URL(new URL(serverUrl), "/api/review/offline");
        } catch (IOException exception) {
            throw new IllegalArgumentException("Invalid Chinish server URL", exception);
        }
        page = new WebView(activity);
        page.setBackgroundColor(activity.getColor(R.color.paper));
        page.getSettings().setJavaScriptEnabled(true);
        page.getSettings().setDomStorageEnabled(true);
        page.getSettings().setAllowFileAccess(false);
        page.getSettings().setAllowContentAccess(false);
        WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(activity))
            .build();
        page.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) {
                if (RETRY.equals(url)) onlinePage.reload();
                return true;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                return !req.isForMainFrame() || shouldOverrideUrlLoading(view, req.getUrl().toString());
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                Uri url = req.getUrl();
                if ("https".equals(url.getScheme()) && "appassets.androidplatform.net".equals(url.getAuthority())
                        && url.getPath() != null && url.getPath().startsWith("/assets/public/")) {
                    WebResourceResponse response = loader.shouldInterceptRequest(url);
                    if (response != null) return response;
                }
                return new WebResourceResponse("text/plain", "UTF-8", new ByteArrayInputStream(new byte[0]));
            }
        });
        page.addJavascriptInterface(new LocalApi(onlinePage), "ChinishOffline");
        page.setVisibility(View.GONE);
        ((ViewGroup) onlinePage.getParent()).addView(page, new ViewGroup.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        page.loadUrl(ENTRY);
    }

    boolean visible() { return page.getVisibility() == View.VISIBLE; }

    void show() {
        page.setVisibility(View.VISIBLE);
        refresh();
    }

    void hide() { page.setVisibility(View.GONE); }

    boolean goBack() {
        if (!page.canGoBack()) return false;
        page.goBack();
        return true;
    }

    void refresh() {
        confirmSignOutIfSessionMissing();
        page.evaluateJavascript("window.refreshOfflineReview && window.refreshOfflineReview()", null);
    }

    synchronized void noteSignOutRequest() {
        String session = sessionFingerprint(sessionCookies());
        if (!session.isEmpty()) reviewSession.edit().putString("sign-out-request", session).commit();
    }

    private synchronized void confirmSignOutIfSessionMissing() {
        if (!sessionFingerprint(sessionCookies()).isEmpty()) return;
        String requested = reviewSession.getString("sign-out-request", "");
        if (requested.isEmpty()) return;
        CookieManager.getInstance().flush();
        reviewSession.edit().remove("sign-out-request").putString("blocked", requested)
            .putInt("sign-outs", reviewSession.getInt("sign-outs", 0) + 1).commit();
    }

    void prepareSignOut(PluginCall call) {
        activity.runOnUiThread(() -> {
            if (destroyed || finishSignOutPreparation != null) {
                call.resolve();
                return;
            }
            finishSignOutPreparation = () -> {
                ui.removeCallbacks(finishSignOutPreparation);
                finishSignOutPreparation = null;
                noteSignOutRequest();
                call.resolve();
            };
            ui.postDelayed(finishSignOutPreparation, 4000);
            page.evaluateJavascript("window.prepareOfflineReviewSignOut && window.prepareOfflineReviewSignOut()", null);
        });
    }

    private String activeSession(String cookies) {
        String session = sessionFingerprint(cookies);
        return session.equals(reviewSession.getString("blocked", "")) ? "" : session;
    }

    static boolean connected(Context context) {
        ConnectivityManager manager = context.getSystemService(ConnectivityManager.class);
        Network active = manager != null ? manager.getActiveNetwork() : null;
        NetworkCapabilities capabilities = active == null ? null : manager.getNetworkCapabilities(active);
        return capabilities != null && capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
    }

    void destroy() {
        destroyed = true;
        if (finishSignOutPreparation != null) ui.removeCallbacks(finishSignOutPreparation);
        network.shutdownNow();
        page.removeJavascriptInterface("ChinishOffline");
        ((ViewGroup) page.getParent()).removeView(page);
        page.destroy();
        dictionary.close();
    }

    private void deliver(String id, int status, String response) {
        activity.runOnUiThread(() -> {
            if (!destroyed) page.evaluateJavascript(
                "window.offlineReply && window.offlineReply(" + JSONObject.quote(id) + "," + status + ","
                    + JSONObject.quote(response) + ")", null);
        });
    }

    private void review(String id, String payload) {
        String cookies = sessionCookies();
        String session = activeSession(cookies);
        if (session.isEmpty()) {
            deliver(id, 401, "");
            return;
        }
        if (!connected(activity)) {
            deliver(id, 0, "");
            return;
        }
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) reviewEndpoint.openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(6_000);
            connection.setReadTimeout(8_000);
            connection.setRequestProperty("Cookie", cookies);
            connection.setRequestProperty("Accept", "application/json");
            if (!payload.isEmpty()) {
                byte[] body = payload.getBytes(StandardCharsets.UTF_8);
                connection.setRequestMethod("POST");
                connection.setRequestProperty("Content-Type", "application/json");
                connection.setDoOutput(true);
                connection.setFixedLengthStreamingMode(body.length);
                try (OutputStream out = connection.getOutputStream()) { out.write(body); }
            }
            int status = connection.getResponseCode();
            if (status != 200) {
                deliver(id, status, "");
                return;
            }
            try (InputStream in = connection.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[8192];
                int count;
                while ((count = in.read(buffer)) != -1) {
                    if (out.size() + count > 16 * 1024 * 1024) throw new IOException("Review response too large");
                    out.write(buffer, 0, count);
                }
                if (!session.equals(activeSession(sessionCookies()))) deliver(id, 0, "");
                else deliver(id, status, out.toString("UTF-8"));
            }
        } catch (IOException exception) {
            deliver(id, 0, "");
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private String sessionCookies() {
        return CookieManager.getInstance().getCookie(reviewEndpoint.toString());
    }

    static String sessionFingerprint(String cookies) {
        if (cookies == null) return "";
        Matcher matcher = SESSION_COOKIE.matcher(cookies);
        ArrayList<String> parts = new ArrayList<>();
        while (matcher.find()) parts.add(matcher.group(1));
        if (parts.isEmpty()) return "";
        Collections.sort(parts);
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            for (String part : parts) {
                digest.update(part.getBytes(StandardCharsets.UTF_8));
                digest.update((byte) 0);
            }
            StringBuilder fingerprint = new StringBuilder(64);
            for (byte value : digest.digest()) {
                fingerprint.append(Character.forDigit((value & 0xff) >>> 4, 16));
                fingerprint.append(Character.forDigit(value & 0x0f, 16));
            }
            return fingerprint.toString();
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException(exception);
        }
    }

    private final class LocalApi {
        private final WebView onlinePage;

        LocalApi(WebView onlinePage) { this.onlinePage = onlinePage; }

        @JavascriptInterface public String sessionFingerprint() {
            return activeSession(sessionCookies());
        }

        @JavascriptInterface public int signOutGeneration() {
            confirmSignOutIfSessionMissing();
            return reviewSession.getInt("sign-outs", 0);
        }

        @JavascriptInterface public void signOutSyncFinished() {
            activity.runOnUiThread(() -> {
                if (finishSignOutPreparation != null) finishSignOutPreparation.run();
            });
        }

        @JavascriptInterface public String search(String query, int offset) {
            try { return dictionary.search(query, offset).toString(); }
            catch (Exception exception) { return "null"; }
        }

        @JavascriptInterface public String level(String level, int offset) {
            try { return dictionary.level(level, offset).toString(); }
            catch (Exception exception) { return "null"; }
        }

        @JavascriptInterface public String detail(String id) {
            try {
                JSONObject word = dictionary.detail(id);
                return word == null ? "null" : word.toString();
            } catch (Exception exception) { return "null"; }
        }

        @JavascriptInterface public void retry() {
            activity.runOnUiThread(onlinePage::reload);
        }

        @JavascriptInterface public void speak(String id, String text) {
            activity.runOnUiThread(() -> {
                ChinishSpeechPlugin speech = activity.speechPlugin();
                ChinishSpeechPlugin.OfflineSpeechCallback done = result -> deliver(id,
                    result == ChinishSpeechPlugin.OfflineSpeechResult.SUCCESS ? 200
                        : result == ChinishSpeechPlugin.OfflineSpeechResult.CANCELLED ? 204 : 503, "");
                if (speech == null) done.complete(ChinishSpeechPlugin.OfflineSpeechResult.UNAVAILABLE);
                else if (!visible()) done.complete(ChinishSpeechPlugin.OfflineSpeechResult.CANCELLED);
                else speech.speakOffline(text, done);
            });
        }

        @JavascriptInterface public void review(String id, String payload) {
            if (payload.length() > 2048 || network.isShutdown()) return;
            network.execute(() -> OfflineApp.this.review(id, payload));
        }
    }
}
