package app.chinish;

import android.content.ActivityNotFoundException;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.ConnectivityManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.Message;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.activity.OnBackPressedCallback;
import androidx.core.graphics.Insets;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import com.getcapacitor.BridgeWebViewClient;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginHandle;

public class MainActivity extends BridgeActivity {
    private OfflineApp offline;
    private boolean pageFailed;
    private NavigationPolicy navigation;
    private final BroadcastReceiver connectivity = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (offline == null) return;
            if (OfflineApp.connected(context)) offline.refresh();
            else showOfflinePage(bridge.getWebView());
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        registerPlugin(ChinishSpeechPlugin.class);
        registerPlugin(ChinishReviewPlugin.class);
        super.onCreate(savedInstanceState);
        if (bridge == null) return;

        WebView webView = bridge.getWebView();
        View container = (View) webView.getParent();
        container.setBackgroundColor(getColor(R.color.brand_dark));
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        getWindow().setStatusBarColor(Color.TRANSPARENT);
        getWindow().setNavigationBarColor(Color.TRANSPARENT);
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), container);
        bars.setAppearanceLightStatusBars(false);
        bars.setAppearanceLightNavigationBars(false);
        ViewCompat.setOnApplyWindowInsetsListener(container, (view, insets) -> {
            Insets safe = insets.getInsets(WindowInsetsCompat.Type.systemBars()
                | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        ViewCompat.requestApplyInsets(container);

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                stopSpeech();
                if (offline != null && offline.visible()) {
                    if (!offline.goBack()) finish();
                } else if (webView.canGoBack()) webView.goBack();
                else finish();
            }
        });
    }

    @Override
    protected void load() {
        CookieManager.getInstance().setAcceptCookie(true);
        super.load();
        navigation = new NavigationPolicy(bridge.getServerUrl());
        WebView webView = bridge.getWebView();
        webView.setBackgroundColor(getColor(R.color.paper));
        webView.getSettings().setAllowFileAccess(false);
        webView.getSettings().setAllowContentAccess(false);
        webView.getSettings().setJavaScriptCanOpenWindowsAutomatically(false);
        webView.getSettings().setSupportMultipleWindows(true);
        offline = new OfflineApp(this, webView, bridge.getServerUrl());
        if (!OfflineApp.connected(this)) showOfflinePage(webView);

        bridge.setWebViewClient(new BridgeWebViewClient(bridge) {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                if (navigation.isSignOut(request.getUrl().toString(), request.getMethod())) offline.noteSignOutRequest();
                return null;
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!request.isForMainFrame()) return false;
                return shouldOverrideUrlLoading(view, request.getUrl().toString());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                if (navigation.destination(url) == NavigationPolicy.Destination.SITE) {
                    return super.shouldOverrideUrlLoading(view, url);
                }
                route(view, url);
                return true;
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                stopSpeech();
                super.onPageStarted(view, url, favicon);
                pageFailed = false;
                offline.refresh();
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                super.onReceivedError(view, request, error);
                if (request.isForMainFrame()) showOfflinePage(view);
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                super.onReceivedHttpError(view, request, response);
                if (request.isForMainFrame() && response.getStatusCode() >= 500) showOfflinePage(view);
            }

            @Override
            public void onPageCommitVisible(WebView view, String url) {
                super.onPageCommitVisible(view, url);
                if (!pageFailed) {
                    offline.hide();
                    view.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);
                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (!pageFailed) offline.refresh();
            }

            @Override
            public void doUpdateVisitedHistory(WebView view, String url, boolean isReload) {
                super.doUpdateVisitedHistory(view, url, isReload);
                offline.refresh();
            }
        });

        webView.setWebChromeClient(new BridgeWebChromeClient(bridge) {
            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
                if (!isUserGesture) return false;
                WebView popup = new WebView(MainActivity.this);
                Runnable dispose = popup::destroy;
                view.postDelayed(dispose, 10_000);
                popup.setWebViewClient(new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView popupView, WebResourceRequest request) {
                        if (request.isForMainFrame()) return shouldOverrideUrlLoading(popupView, request.getUrl().toString());
                        return true;
                    }

                    @Override
                    public boolean shouldOverrideUrlLoading(WebView popupView, String url) {
                        route(view, url);
                        view.removeCallbacks(dispose);
                        view.post(dispose);
                        return true;
                    }
                });
                ((WebView.WebViewTransport) resultMsg.obj).setWebView(popup);
                resultMsg.sendToTarget();
                return true;
            }
        });
    }

    void prepareOfflineReviewSignOut(PluginCall call) {
        if (offline != null) offline.prepareSignOut(call);
        else call.resolve();
    }

    private void stopSpeech() {
        ChinishSpeechPlugin speech = speechPlugin();
        if (speech != null) speech.stopForLifecycle();
    }

    ChinishSpeechPlugin speechPlugin() {
        PluginHandle handle = bridge.getPlugin(ChinishSpeechPlugin.NAME);
        return handle != null && handle.getInstance() instanceof ChinishSpeechPlugin speech ? speech : null;
    }

    private void route(WebView view, String url) {
        switch (navigation.destination(url)) {
            case SITE -> view.loadUrl(url);
            case EXTERNAL -> {
                Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                intent.addCategory(Intent.CATEGORY_BROWSABLE);
                try {
                    startActivity(intent);
                } catch (ActivityNotFoundException ignored) {}
            }
            case BLOCK -> {}
        }
    }

    private void showOfflinePage(WebView view) {
        pageFailed = true;
        if (!offline.visible()) stopSpeech();
        view.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        offline.show();
    }

    @Override
    public void onStart() {
        super.onStart();
        registerReceiver(connectivity, new IntentFilter(ConnectivityManager.CONNECTIVITY_ACTION));
    }

    @Override
    public void onStop() {
        unregisterReceiver(connectivity);
        super.onStop();
    }

    @Override
    public void onResume() {
        super.onResume();
        if (offline != null) offline.refresh();
    }

    @Override
    public void onDestroy() {
        if (offline != null) offline.destroy();
        super.onDestroy();
    }
}
