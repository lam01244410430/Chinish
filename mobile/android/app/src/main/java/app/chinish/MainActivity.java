package app.chinish;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Message;
import android.view.View;
import android.view.ViewGroup;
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
import com.getcapacitor.PluginHandle;

public class MainActivity extends BridgeActivity {
    private static final String RETRY_URL = "chinish-retry://reload";
    private WebView offlinePage;
    private boolean pageFailed;
    private NavigationPolicy navigation;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        registerPlugin(ChinishSpeechPlugin.class);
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
                if (webView.canGoBack()) webView.goBack();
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

        bridge.setWebViewClient(new BridgeWebViewClient(bridge) {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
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
                if (!pageFailed && offlinePage != null) {
                    offlinePage.setVisibility(View.GONE);
                    view.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);
                }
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

    private void stopSpeech() {
        PluginHandle handle = bridge.getPlugin(ChinishSpeechPlugin.NAME);
        if (handle != null && handle.getInstance() instanceof ChinishSpeechPlugin speech) {
            speech.stopForLifecycle();
        }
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
        if (offlinePage == null) {
            offlinePage = new WebView(this);
            offlinePage.setBackgroundColor(getColor(R.color.paper));
            offlinePage.getSettings().setAllowFileAccess(false);
            offlinePage.getSettings().setAllowContentAccess(false);
            offlinePage.setWebViewClient(new WebViewClient() {
                @Override
                public boolean shouldOverrideUrlLoading(WebView fallback, WebResourceRequest request) {
                    if (request.isForMainFrame()) return shouldOverrideUrlLoading(fallback, request.getUrl().toString());
                    return true;
                }

                @Override
                public boolean shouldOverrideUrlLoading(WebView fallback, String url) {
                    if (RETRY_URL.equals(url)) view.reload();
                    return true;
                }
            });
            ((ViewGroup) view.getParent()).addView(offlinePage, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            offlinePage.loadUrl("file:///android_asset/public/index.html");
        }
        view.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        offlinePage.setVisibility(View.VISIBLE);
    }

    @Override
    public void onDestroy() {
        if (offlinePage != null) {
            ((ViewGroup) offlinePage.getParent()).removeView(offlinePage);
            offlinePage.destroy();
        }
        super.onDestroy();
    }
}
