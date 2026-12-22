package com.cuberush.app;

import android.annotation.SuppressLint;
import android.app.Dialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.util.Base64;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.credentials.ClearCredentialStateRequest;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.ClearCredentialException;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.credentials.exceptions.GetCredentialProviderConfigurationException;
import androidx.credentials.exceptions.GetCredentialUnsupportedException;
import androidx.credentials.exceptions.NoCredentialException;
import androidx.webkit.WebViewAssetLoader;

import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import com.google.android.libraries.identity.googleid.GoogleIdTokenParsingException;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.security.MessageDigest;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

public class MainActivity extends AppCompatActivity {

    private static final String APP_ORIGIN_HOST = "appassets.androidplatform.net";
    private static final String APP_ENTRY_URL = "https://" + APP_ORIGIN_HOST + "/assets/www/index.html";
    private static final String PKG_YOUTUBE = "com.google.android.youtube";
    private static final String PKG_FACEBOOK = "com.facebook.katana";
    private static final String PKG_INSTAGRAM = "com.instagram.android";

    private WebView webView;
    private WebViewAssetLoader assetLoader;
    private Dialog authDialog;
    private WebView authWebView;
    private boolean authDialogClosing = false;
    private CancellationSignal googleSignInCancellation;
    private long lastBackPressedMs = 0L;
    private final Handler handler = new Handler(Looper.getMainLooper());

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(@Nullable Bundle savedInstanceState) {
        // Clean Android 12+ launch icon transitioning immediately to the single animated 3D web splash
        SplashScreen.installSplashScreen(this);
        super.onCreate(savedInstanceState);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        setContentView(R.layout.activity_main);

        View rootView = findViewById(R.id.root_container);
        webView = findViewById(R.id.webview);

        // Apply exact system bar + cutout insets so header & fixed bottom bar never overlap Android bars or jump
        ViewCompat.setOnApplyWindowInsetsListener(rootView, (v, windowInsets) -> {
            Insets sysBars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
            );
            v.setPadding(sysBars.left, sysBars.top, sysBars.right, sysBars.bottom);
            return windowInsets;
        });
        ViewCompat.requestApplyInsets(rootView);

        // Serves local HTML/CSS/JS over HTTPS origin so ES modules, Web Workers & WebGL work seamlessly
        assetLoader = new WebViewAssetLoader.Builder()
                .setDomain(APP_ORIGIN_HOST)
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        // Enable cookies & third-party cookies so Firebase Auth hidden iframe <-> embedded popup share session state
        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setSupportMultipleWindows(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setCacheMode(isNetworkAvailable() ? WebSettings.LOAD_DEFAULT : WebSettings.LOAD_CACHE_ELSE_NETWORK);
        // Disable desktop overview scaling & system text zoom so mobile viewport and bottom nav stay exact
        settings.setUseWideViewPort(false);
        settings.setLoadWithOverviewMode(false);
        settings.setTextZoom(100);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);

        // Use default GPU surface compositing (LAYER_TYPE_NONE) — forcing LAYER_TYPE_HARDWARE breaks WebGL on many Android GPUs
        webView.setLayerType(View.LAYER_TYPE_NONE, null);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onCreateWindow(
                    WebView view,
                    boolean isDialog,
                    boolean isUserGesture,
                    Message resultMsg
            ) {
                if (resultMsg == null || !(resultMsg.obj instanceof WebView.WebViewTransport)) {
                    return false;
                }
                return openEmbeddedAuthDialog(resultMsg);
            }

            @Override
            public void onCloseWindow(WebView window) {
                if (window == authWebView) {
                    closeEmbeddedAuthDialog(true);
                }
            }
        });
        webView.addJavascriptInterface(new CubeRushBridge(), "CubeRushAndroid");

        webView.setWebViewClient(new WebViewClient() {
            @Nullable
            @Override
            public WebResourceResponse shouldInterceptRequest(
                    @NonNull WebView view,
                    @NonNull WebResourceRequest request
            ) {
                return interceptAppAssetRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(
                    @NonNull WebView view,
                    @NonNull WebResourceRequest request
            ) {
                Uri uri = request.getUrl();
                String host = uri.getHost();
                String scheme = uri.getScheme();
                if ("about".equalsIgnoreCase(scheme) || APP_ORIGIN_HOST.equals(host)) {
                    return false;
                }
                // Keep Firebase / Google / Meta auth navigations inside the app instead of ejecting to external browser
                if (isAuthHost(host)) {
                    return false;
                }
                if ("https".equalsIgnoreCase(scheme) || "http".equalsIgnoreCase(scheme)) {
                    Intent intent = new Intent(Intent.ACTION_VIEW, uri);
                    try {
                        startActivity(intent);
                        return true;
                    } catch (Exception ignored) {
                        return false;
                    }
                }
                return true;
            }
        });

        webView.loadUrl(APP_ENTRY_URL);

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (authDialog != null && authDialog.isShowing()) {
                    if (authWebView != null && authWebView.canGoBack()) {
                        authWebView.goBack();
                    } else {
                        closeEmbeddedAuthDialog(false);
                    }
                    return;
                }
                if (webView != null && webView.canGoBack()) {
                    webView.goBack();
                    return;
                }
                long now = System.currentTimeMillis();
                if (now - lastBackPressedMs < 1800) {
                    finish();
                } else {
                    lastBackPressedMs = now;
                    Toast.makeText(MainActivity.this, R.string.exit_confirm, Toast.LENGTH_SHORT).show();
                }
            }
        });
    }

    @Nullable
    private WebResourceResponse interceptAppAssetRequest(@NonNull Uri uri) {
        if (!APP_ORIGIN_HOST.equals(uri.getHost())) {
            return null;
        }
        String path = uri.getPath();
        if (path != null && path.startsWith("/assets/")) {
            String mime = mimeTypeForPath(path);
            if (mime != null) {
                try {
                    String assetPath = path.substring("/assets/".length());
                    InputStream stream = getAssets().open(assetPath);
                    Map<String, String> headers = new HashMap<>();
                    headers.put("Access-Control-Allow-Origin", "*");
                    headers.put(
                            "Cache-Control",
                            path.endsWith(".html") ? "no-cache" : "public, max-age=31536000, immutable"
                    );
                    String encoding = mime.startsWith("text/") || mime.contains("javascript") || mime.contains("json")
                            ? "UTF-8"
                            : null;
                    return new WebResourceResponse(mime, encoding, 200, "OK", headers, stream);
                } catch (Exception ignored) {
                    // Fall back to AndroidX assetLoader
                }
            }
        }
        return assetLoader != null ? assetLoader.shouldInterceptRequest(uri) : null;
    }

    private boolean isAuthHost(@Nullable String host) {
        if (host == null || host.isEmpty()) return false;
        String h = host.toLowerCase();
        return h.endsWith(".firebaseapp.com")
                || h.equals("firebaseapp.com")
                || h.endsWith(".web.app")
                || h.equals("web.app")
                || h.endsWith(".googleapis.com")
                || h.endsWith(".gstatic.com")
                || h.endsWith(".googleusercontent.com")
                || h.endsWith(".google.com")
                || h.equals("google.com")
                || h.matches("(?:[a-z0-9-]+\\.)?google\\.[a-z]{2,3}(?:\\.[a-z]{2})?")
                || h.matches("accounts\\.google\\.[a-z]{2,3}(?:\\.[a-z]{2})?")
                || h.endsWith(".facebook.com")
                || h.equals("facebook.com")
                || h.endsWith(".instagram.com")
                || h.equals("instagram.com")
                || h.endsWith(".meta.com")
                || h.equals("meta.com");
    }

    private String buildEmbeddedBrowserUserAgent(@Nullable String baseUa) {
        if (baseUa == null || baseUa.isEmpty()) return "";
        return baseUa
                .replace("; wv", "")
                .replaceAll("\\bwv\\b", "")
                .replaceAll("Version/\\d+\\.\\d+\\s*", "")
                .replaceAll("\\s{2,}", " ")
                .trim();
    }

    private int dp(int value) {
        return Math.round(TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP,
                value,
                getResources().getDisplayMetrics()
        ));
    }

    @SuppressLint("SetJavaScriptEnabled")
    private boolean openEmbeddedAuthDialog(@NonNull Message resultMsg) {
        closeEmbeddedAuthDialog(false);
        authDialogClosing = false;

        final Dialog dialog = new Dialog(this);
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
        dialog.setCanceledOnTouchOutside(false);

        final LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        GradientDrawable cardBg = new GradientDrawable();
        cardBg.setColor(Color.WHITE);
        cardBg.setCornerRadius(dp(20));
        cardBg.setStroke(dp(1), Color.parseColor("#CBD5E1"));
        card.setBackground(cardBg);
        card.setClipToOutline(true);

        // Clean CubeRush header bar inside the embedded auth modal
        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setBackgroundColor(Color.parseColor("#E7ECF5"));
        header.setPadding(dp(16), dp(10), dp(10), dp(10));

        LinearLayout titleWrap = new LinearLayout(this);
        titleWrap.setOrientation(LinearLayout.VERTICAL);
        LinearLayout.LayoutParams titleWrapLp = new LinearLayout.LayoutParams(
                0,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                1f
        );
        titleWrap.setLayoutParams(titleWrapLp);

        final TextView titleView = new TextView(this);
        titleView.setText("Sign in");
        titleView.setTextColor(Color.parseColor("#1F2937"));
        titleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        titleView.setTypeface(Typeface.DEFAULT_BOLD);
        titleView.setSingleLine(true);
        titleWrap.addView(titleView);

        final TextView hostView = new TextView(this);
        hostView.setText("Connecting securely...");
        hostView.setTextColor(Color.parseColor("#526179"));
        hostView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        hostView.setSingleLine(true);
        titleWrap.addView(hostView);

        final TextView closeBtn = new TextView(this);
        closeBtn.setText("✕");
        closeBtn.setGravity(Gravity.CENTER);
        closeBtn.setTextColor(Color.parseColor("#374151"));
        closeBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        closeBtn.setTypeface(Typeface.DEFAULT_BOLD);
        GradientDrawable closeBg = new GradientDrawable();
        closeBg.setShape(GradientDrawable.OVAL);
        closeBg.setColor(Color.parseColor("#DCE4F1"));
        closeBtn.setBackground(closeBg);
        LinearLayout.LayoutParams closeLp = new LinearLayout.LayoutParams(dp(34), dp(34));
        closeLp.leftMargin = dp(8);
        closeBtn.setLayoutParams(closeLp);
        closeBtn.setContentDescription("Close sign-in window");
        closeBtn.setOnClickListener(v -> closeEmbeddedAuthDialog(false));

        header.addView(titleWrap);
        header.addView(closeBtn);
        card.addView(header, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        ));

        // Thin amber progress bar while loading account selector
        final ProgressBar progressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progressBar.setMax(100);
        progressBar.setProgress(15);
        progressBar.setProgressTintList(android.content.res.ColorStateList.valueOf(Color.parseColor("#F59E0B")));
        progressBar.setProgressBackgroundTintList(android.content.res.ColorStateList.valueOf(Color.parseColor("#E2E8F0")));
        card.addView(progressBar, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                dp(3)
        ));

        final FrameLayout contentFrame = new FrameLayout(this);
        contentFrame.setBackgroundColor(Color.WHITE);
        card.addView(contentFrame, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                1f
        ));

        final WebView popupWebView = new WebView(this);
        popupWebView.setBackgroundColor(Color.WHITE);
        popupWebView.setLayerType(View.LAYER_TYPE_NONE, null);
        popupWebView.setOverScrollMode(View.OVER_SCROLL_NEVER);

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(popupWebView, true);

        WebSettings pSettings = popupWebView.getSettings();
        pSettings.setJavaScriptEnabled(true);
        pSettings.setJavaScriptCanOpenWindowsAutomatically(true);
        pSettings.setSupportMultipleWindows(true);
        pSettings.setDomStorageEnabled(true);
        pSettings.setDatabaseEnabled(true);
        pSettings.setAllowFileAccess(false);
        pSettings.setAllowContentAccess(false);
        pSettings.setAllowFileAccessFromFileURLs(false);
        pSettings.setAllowUniversalAccessFromFileURLs(false);
        pSettings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        pSettings.setUseWideViewPort(true);
        pSettings.setLoadWithOverviewMode(true);
        pSettings.setTextZoom(100);
        pSettings.setSupportZoom(true);
        pSettings.setBuiltInZoomControls(true);
        pSettings.setDisplayZoomControls(false);
        pSettings.setCacheMode(WebSettings.LOAD_DEFAULT);

        String cleanUa = buildEmbeddedBrowserUserAgent(pSettings.getUserAgentString());
        if (!cleanUa.isEmpty()) {
            pSettings.setUserAgentString(cleanUa);
        }

        // Security: Never attach CubeRushAndroid JS bridge to popupWebView (external OAuth pages load here)

        // Inline error overlay inside the embedded dialog (replaces blank white error screens)
        final LinearLayout errorOverlay = new LinearLayout(this);
        errorOverlay.setOrientation(LinearLayout.VERTICAL);
        errorOverlay.setGravity(Gravity.CENTER);
        errorOverlay.setBackgroundColor(Color.WHITE);
        errorOverlay.setPadding(dp(24), dp(24), dp(24), dp(24));
        errorOverlay.setVisibility(View.GONE);

        final TextView errTitle = new TextView(this);
        errTitle.setText("Could not load sign-in");
        errTitle.setTextColor(Color.parseColor("#1F2937"));
        errTitle.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        errTitle.setTypeface(Typeface.DEFAULT_BOLD);
        errTitle.setGravity(Gravity.CENTER);
        errorOverlay.addView(errTitle);

        final TextView errMsg = new TextView(this);
        errMsg.setText("Check your internet connection and tap Retry to continue.");
        errMsg.setTextColor(Color.parseColor("#526179"));
        errMsg.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        errMsg.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams errMsgLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        );
        errMsgLp.topMargin = dp(8);
        errMsgLp.bottomMargin = dp(18);
        errorOverlay.addView(errMsg, errMsgLp);

        final TextView retryBtn = new TextView(this);
        retryBtn.setText("Retry Sign-In");
        retryBtn.setTextColor(Color.WHITE);
        retryBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        retryBtn.setTypeface(Typeface.DEFAULT_BOLD);
        retryBtn.setGravity(Gravity.CENTER);
        retryBtn.setPadding(dp(22), dp(10), dp(22), dp(10));
        GradientDrawable retryBg = new GradientDrawable();
        retryBg.setColor(Color.parseColor("#F59E0B"));
        retryBg.setCornerRadius(dp(12));
        retryBtn.setBackground(retryBg);
        retryBtn.setOnClickListener(v -> {
            errorOverlay.setVisibility(View.GONE);
            popupWebView.reload();
        });
        errorOverlay.addView(retryBtn);

        contentFrame.addView(popupWebView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        contentFrame.addView(errorOverlay, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        popupWebView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                if (newProgress >= 100) {
                    progressBar.setVisibility(View.INVISIBLE);
                } else {
                    progressBar.setVisibility(View.VISIBLE);
                    progressBar.setProgress(Math.max(8, newProgress));
                }
            }

            @Override
            public void onReceivedTitle(WebView view, String title) {
                if (title != null && !title.trim().isEmpty()
                        && !title.startsWith("http://")
                        && !title.startsWith("https://")
                        && !title.equalsIgnoreCase("about:blank")) {
                    titleView.setText(title.trim());
                }
            }

            @Override
            public void onCloseWindow(WebView window) {
                closeEmbeddedAuthDialog(true);
            }

            @Override
            public boolean onCreateWindow(
                    WebView view,
                    boolean isDialog,
                    boolean isUserGesture,
                    Message nestedMsg
            ) {
                // Keep any nested OAuth / 2FA window inside this same embedded WebView
                WebView.HitTestResult hit = view.getHitTestResult();
                String extra = hit != null ? hit.getExtra() : null;
                if (extra != null && (extra.startsWith("https://") || extra.startsWith("http://"))) {
                    view.loadUrl(extra);
                }
                return false;
            }
        });

        popupWebView.setWebViewClient(new WebViewClient() {
            @Nullable
            @Override
            public WebResourceResponse shouldInterceptRequest(
                    @NonNull WebView view,
                    @NonNull WebResourceRequest request
            ) {
                return interceptAppAssetRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(
                    @NonNull WebView view,
                    @NonNull WebResourceRequest request
            ) {
                Uri uri = request.getUrl();
                String scheme = uri.getScheme();
                if ("about".equalsIgnoreCase(scheme)
                        || "https".equalsIgnoreCase(scheme)
                        || "http".equalsIgnoreCase(scheme)) {
                    // Keep the entire OAuth sign-in flow strictly inside the embedded window
                    return false;
                }
                // Safely block custom/intent schemes so Android never ejects to external browser
                return true;
            }

            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                errorOverlay.setVisibility(View.GONE);
                progressBar.setVisibility(View.VISIBLE);
                if (url != null && !url.startsWith("about:")) {
                    try {
                        String h = Uri.parse(url).getHost();
                        if (h != null && !h.isEmpty()) {
                            hostView.setText(h);
                        }
                    } catch (Exception ignored) {
                    }
                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                progressBar.setVisibility(View.INVISIBLE);
                try {
                    CookieManager.getInstance().flush();
                } catch (Exception ignored) {
                }
            }

            @Override
            public void onReceivedError(
                    WebView view,
                    WebResourceRequest request,
                    WebResourceError error
            ) {
                if (request != null && request.isForMainFrame()) {
                    progressBar.setVisibility(View.INVISIBLE);
                    if (error != null && error.getDescription() != null) {
                        errMsg.setText(error.getDescription().toString());
                    }
                    errorOverlay.setVisibility(View.VISIBLE);
                }
            }
        });

        dialog.setContentView(card);
        dialog.setOnKeyListener((d, keyCode, event) -> {
            if (keyCode == android.view.KeyEvent.KEYCODE_BACK) {
                if (event.getAction() == android.view.KeyEvent.ACTION_UP) {
                    if (popupWebView.canGoBack()) {
                        popupWebView.goBack();
                    } else {
                        closeEmbeddedAuthDialog(false);
                    }
                }
                return true;
            }
            return false;
        });
        dialog.setOnCancelListener(d -> closeEmbeddedAuthDialog(false));
        dialog.setOnDismissListener(d -> {
            if (!authDialogClosing && authDialog == dialog) {
                closeEmbeddedAuthDialog(false);
            }
        });

        Window window = dialog.getWindow();
        if (window != null) {
            window.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
            window.setDimAmount(0.55f);
            window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
            int width = (int) (getResources().getDisplayMetrics().widthPixels * 0.94f);
            int height = (int) (getResources().getDisplayMetrics().heightPixels * 0.84f);
            window.setLayout(width, height);
        }

        authDialog = dialog;
        authWebView = popupWebView;
        dialog.show();

        WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
        transport.setWebView(popupWebView);
        resultMsg.sendToTarget();
        return true;
    }

    private void closeEmbeddedAuthDialog(boolean delayDestroyForPostMessage) {
        if (authDialogClosing) return;
        authDialogClosing = true;

        final Dialog dialogToClose = authDialog;
        final WebView webViewToDestroy = authWebView;
        authDialog = null;
        authWebView = null;

        try {
            CookieManager.getInstance().flush();
        } catch (Exception ignored) {
        }

        if (dialogToClose != null) {
            try {
                if (dialogToClose.isShowing()) {
                    dialogToClose.dismiss();
                }
            } catch (Exception ignored) {
            }
        }

        if (webViewToDestroy != null) {
            Runnable destroyTask = () -> {
                try {
                    ViewGroup parent = (ViewGroup) webViewToDestroy.getParent();
                    if (parent != null) {
                        parent.removeView(webViewToDestroy);
                    }
                    webViewToDestroy.stopLoading();
                    webViewToDestroy.setWebChromeClient(null);
                    webViewToDestroy.setWebViewClient(new WebViewClient());
                    webViewToDestroy.removeAllViews();
                    webViewToDestroy.destroy();
                } catch (Exception ignored) {
                }
            };
            if (delayDestroyForPostMessage) {
                // Allow Firebase popup handler's final postMessage to finish flushing to opener
                handler.postDelayed(destroyTask, 220);
            } else {
                destroyTask.run();
            }
        }

        authDialogClosing = false;
    }

    @Nullable
    private String mimeTypeForPath(String path) {
        String lower = path.toLowerCase();
        if (lower.endsWith(".html") || lower.endsWith(".htm")) return "text/html";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".wasm")) return "application/wasm";
        if (lower.endsWith(".woff2")) return "font/woff2";
        if (lower.endsWith(".woff")) return "font/woff";
        if (lower.endsWith(".ico")) return "image/x-icon";
        return null;
    }

    private boolean isNetworkAvailable() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return false;
            Network active = cm.getActiveNetwork();
            if (active == null) return false;
            NetworkCapabilities caps = cm.getNetworkCapabilities(active);
            return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
        } catch (Exception ignored) {
            return true;
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.getSettings().setCacheMode(
                    isNetworkAvailable() ? WebSettings.LOAD_DEFAULT : WebSettings.LOAD_CACHE_ELSE_NETWORK
            );
            webView.onResume();
        }
        if (authWebView != null) {
            authWebView.onResume();
        }
    }

    @Override
    protected void onPause() {
        try {
            CookieManager.getInstance().flush();
        } catch (Exception ignored) {
        }
        if (authWebView != null) authWebView.onPause();
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        if (googleSignInCancellation != null) {
            try {
                googleSignInCancellation.cancel();
            } catch (Exception ignored) {
            }
            googleSignInCancellation = null;
        }
        closeEmbeddedAuthDialog(false);
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private String packageForPlatform(String platform) {
        if (platform == null) return null;
        switch (platform.toLowerCase()) {
            case "youtube":
                return PKG_YOUTUBE;
            case "facebook":
                return PKG_FACEBOOK;
            case "instagram":
                return PKG_INSTAGRAM;
            default:
                return null;
        }
    }

    private boolean isPackageInstalled(String pkg) {
        if (pkg == null) return false;
        try {
            getPackageManager().getPackageInfo(pkg, PackageManager.GET_ACTIVITIES);
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    private void dispatchNativeGoogleResult(@NonNull JSONObject payload) {
        handler.post(() -> {
            if (webView == null || isFinishing() || isDestroyed()) return;
            String js = "window.__cubeRushNativeGoogleAuth && window.__cubeRushNativeGoogleAuth("
                    + payload.toString() + ");";
            webView.evaluateJavascript(js, null);
        });
    }

    private void sendNativeGoogleError(boolean cancelled, boolean fallbackToWeb, @NonNull String code, @NonNull String message) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("ok", false);
            obj.put("cancelled", cancelled);
            obj.put("fallbackToWeb", fallbackToWeb);
            obj.put("code", code);
            obj.put("message", message);
            dispatchNativeGoogleResult(obj);
        } catch (Exception ignored) {
        }
    }

    private String getAppSigningSha1() {
        try {
            Signature[] signatures = null;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                PackageInfo info = getPackageManager().getPackageInfo(
                        getPackageName(),
                        PackageManager.GET_SIGNING_CERTIFICATES
                );
                SigningInfo signingInfo = info.signingInfo;
                if (signingInfo != null) {
                    signatures = signingInfo.hasMultipleSigners()
                            ? signingInfo.getApkContentsSigners()
                            : signingInfo.getSigningCertificateHistory();
                }
            } else {
                @SuppressWarnings("deprecation")
                PackageInfo info = getPackageManager().getPackageInfo(
                        getPackageName(),
                        PackageManager.GET_SIGNATURES
                );
                signatures = info.signatures;
            }
            if (signatures == null || signatures.length == 0) return "unknown";
            byte[] digest = MessageDigest.getInstance("SHA-1").digest(signatures[0].toByteArray());
            StringBuilder sb = new StringBuilder(digest.length * 3);
            for (int i = 0; i < digest.length; i++) {
                if (i > 0) sb.append(':');
                sb.append(String.format(Locale.US, "%02X", digest[i]));
            }
            return sb.toString();
        } catch (Exception ignored) {
            return "unknown";
        }
    }

    private boolean isSha1ConfigError(@Nullable String rawMessage) {
        if (rawMessage == null || rawMessage.isEmpty()) return false;
        String lower = rawMessage.toLowerCase();
        return lower.contains("28444")
                || lower.contains("developer console")
                || lower.contains("reauth failed")
                || lower.contains("account reauth")
                || lower.contains("developer_error")
                || lower.contains("signature")
                || lower.contains("caller is not allowed")
                || lower.contains("[10]")
                || lower.contains("status code: 10")
                || lower.contains("api exception: 10")
                || lower.contains("[16]")
                || lower.contains("status code: 16")
                || lower.contains("api exception: 16");
    }

    private class CubeRushBridge {

        @JavascriptInterface
        public boolean isAndroidApp() {
            return true;
        }

        @JavascriptInterface
        public boolean supportsNativeGoogleSignIn() {
            return true;
        }

        @JavascriptInterface
        public void startNativeGoogleSignIn(final String serverClientId) {
            if (serverClientId == null || serverClientId.trim().isEmpty()) {
                sendNativeGoogleError(
                        false,
                        true,
                        "missing_client_id",
                        "Google Sign-In client ID is missing."
                );
                return;
            }
            final String trimmedClientId = serverClientId.trim();
            handler.post(() -> {
                if (isFinishing() || isDestroyed()) return;

                if (googleSignInCancellation != null) {
                    try {
                        googleSignInCancellation.cancel();
                    } catch (Exception ignored) {
                    }
                    googleSignInCancellation = null;
                }

                final CancellationSignal currentSignal = new CancellationSignal();
                googleSignInCancellation = currentSignal;

                try {
                    CredentialManager credentialManager = CredentialManager.create(MainActivity.this);
                    GetSignInWithGoogleOption googleOption =
                            new GetSignInWithGoogleOption.Builder(trimmedClientId).build();
                    GetCredentialRequest request = new GetCredentialRequest.Builder()
                            .addCredentialOption(googleOption)
                            .build();

                    credentialManager.getCredentialAsync(
                            MainActivity.this,
                            request,
                            currentSignal,
                            ContextCompat.getMainExecutor(MainActivity.this),
                            new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                                @Override
                                public void onResult(GetCredentialResponse response) {
                                    if (googleSignInCancellation != currentSignal) return;
                                    googleSignInCancellation = null;

                                    try {
                                        Credential credential = response.getCredential();
                                        if (credential instanceof CustomCredential
                                                && GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())) {
                                            GoogleIdTokenCredential googleCred =
                                                    GoogleIdTokenCredential.createFrom(credential.getData());
                                            String idToken = googleCred.getIdToken();
                                            if (idToken == null || idToken.trim().isEmpty()) {
                                                sendNativeGoogleError(
                                                        false,
                                                        true,
                                                        "empty_token",
                                                        "Google did not return an ID token."
                                                );
                                                return;
                                            }
                                            JSONObject payload = new JSONObject();
                                            payload.put("ok", true);
                                            payload.put("idToken", idToken);
                                            dispatchNativeGoogleResult(payload);
                                        } else {
                                            sendNativeGoogleError(
                                                    false,
                                                    true,
                                                    "unexpected_credential",
                                                    "Received an unsupported credential type from Google."
                                            );
                                        }
                                    } catch (Exception err) {
                                        if (err instanceof GoogleIdTokenParsingException) {
                                            sendNativeGoogleError(
                                                    false,
                                                    true,
                                                    "parse_error",
                                                    "Could not read the selected Google account token."
                                            );
                                        } else {
                                            sendNativeGoogleError(
                                                    false,
                                                    true,
                                                    "error",
                                                    "Could not finish Google sign-in on this device."
                                            );
                                        }
                                    }
                                }

                                @Override
                                public void onError(@NonNull GetCredentialException e) {
                                    if (googleSignInCancellation != currentSignal) return;
                                    googleSignInCancellation = null;

                                    String rawMsg = e.getMessage() != null ? e.getMessage().trim() : "";
                                    String pkgName = getPackageName();
                                    String appSha1 = getAppSigningSha1();

                                    // Check config / SHA-1 / reauth errors BEFORE cancellation, because Play Services
                                    // frequently wraps [16]/[28444]/SHA-1 mismatches inside GetCredentialCancellationException.
                                    if (isSha1ConfigError(rawMsg)) {
                                        sendNativeGoogleError(
                                                false,
                                                false,
                                                "sha1_config",
                                                "Google Sign-In blocked ("
                                                        + rawMsg
                                                        + "). Add package \""
                                                        + pkgName
                                                        + "\" and SHA-1 \""
                                                        + appSha1
                                                        + "\" in Firebase Console → Project settings."
                                        );
                                        return;
                                    }

                                    if (e instanceof GetCredentialCancellationException) {
                                        String detail = !rawMsg.isEmpty()
                                                ? "Google sign-in was cancelled ("
                                                        + rawMsg
                                                        + "). Package: "
                                                        + pkgName
                                                        + " | SHA-1: "
                                                        + appSha1
                                                : "Google sign-in was cancelled. Package: "
                                                        + pkgName
                                                        + " | SHA-1: "
                                                        + appSha1;
                                        sendNativeGoogleError(
                                                true,
                                                false,
                                                "cancelled",
                                                detail
                                        );
                                        return;
                                    }

                                    if (e instanceof NoCredentialException) {
                                        sendNativeGoogleError(
                                                false,
                                                true,
                                                "no_credential",
                                                "No Google accounts found on this device. Opening in-app Google sign-in."
                                        );
                                        return;
                                    }

                                    if (e instanceof GetCredentialUnsupportedException
                                            || e instanceof GetCredentialProviderConfigurationException) {
                                        sendNativeGoogleError(
                                                false,
                                                true,
                                                "unsupported",
                                                "Native Google account picker is unavailable on this device."
                                        );
                                        return;
                                    }

                                    sendNativeGoogleError(
                                            false,
                                            true,
                                            "error",
                                            !rawMsg.isEmpty() ? rawMsg : "Could not open device Google account picker."
                                    );
                                }
                            }
                    );
                } catch (Exception err) {
                    if (googleSignInCancellation == currentSignal) {
                        googleSignInCancellation = null;
                    }
                    sendNativeGoogleError(
                            false,
                            true,
                            "init_error",
                            "Native Google account picker could not start on this device."
                    );
                }
            });
        }

        @JavascriptInterface
        public void clearNativeGoogleCredential() {
            handler.post(() -> {
                if (isFinishing() || isDestroyed()) return;
                try {
                    CredentialManager credentialManager = CredentialManager.create(MainActivity.this);
                    credentialManager.clearCredentialStateAsync(
                            new ClearCredentialStateRequest(),
                            null,
                            ContextCompat.getMainExecutor(MainActivity.this),
                            new CredentialManagerCallback<Void, ClearCredentialException>() {
                                @Override
                                public void onResult(Void result) {
                                    // Cleared cached native credential state
                                }

                                @Override
                                public void onError(@NonNull ClearCredentialException e) {
                                    // Non-fatal on sign-out
                                }
                            }
                    );
                } catch (Exception ignored) {
                }
            });
        }

        @JavascriptInterface
        public String getInstalledSocialApps() {
            try {
                JSONObject obj = new JSONObject();
                obj.put("youtube", isPackageInstalled(PKG_YOUTUBE));
                obj.put("facebook", isPackageInstalled(PKG_FACEBOOK));
                obj.put("instagram", isPackageInstalled(PKG_INSTAGRAM));
                return obj.toString();
            } catch (Exception ignored) {
                return "{\"youtube\":false,\"facebook\":false,\"instagram\":false}";
            }
        }

        @JavascriptInterface
        public boolean openSocialApp(String platform) {
            final String pkg = packageForPlatform(platform);
            if (pkg == null || !isPackageInstalled(pkg)) return false;
            handler.post(() -> {
                try {
                    Intent launch = getPackageManager().getLaunchIntentForPackage(pkg);
                    if (launch != null) {
                        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(launch);
                    }
                } catch (Exception ignored) {
                }
            });
            return true;
        }

        @JavascriptInterface
        public boolean shareVideoToApp(String platform, String base64Data, String mimeType, String captionText) {
            if (base64Data == null || base64Data.isEmpty()) return false;
            final String safeMime = (mimeType != null && mimeType.startsWith("video/")) ? mimeType : "video/webm";
            final String ext = safeMime.toLowerCase().contains("mp4") ? "mp4" : "webm";
            final String targetPkg = packageForPlatform(platform);

            try {
                byte[] videoBytes = Base64.decode(base64Data, Base64.DEFAULT);
                if (videoBytes.length == 0) return false;

                File shareDir = new File(getCacheDir(), "shared_videos");
                if (!shareDir.exists() && !shareDir.mkdirs()) return false;

                File[] existing = shareDir.listFiles();
                if (existing != null) {
                    for (File f : existing) {
                        try {
                            //noinspection ResultOfMethodCallIgnored
                            f.delete();
                        } catch (Exception ignored) {
                        }
                    }
                }

                File outFile = new File(shareDir, "cuberush-video." + ext);
                FileOutputStream fos = new FileOutputStream(outFile);
                fos.write(videoBytes);
                fos.flush();
                fos.close();

                final Uri contentUri = FileProvider.getUriForFile(
                        MainActivity.this,
                        getPackageName() + ".fileprovider",
                        outFile
                );

                handler.post(() -> {
                    try {
                        if (captionText != null && !captionText.trim().isEmpty()) {
                            ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                            if (cm != null) {
                                cm.setPrimaryClip(ClipData.newPlainText("CubeRush Caption", captionText));
                            }
                        }

                        Intent shareIntent = new Intent(Intent.ACTION_SEND);
                        shareIntent.setType(safeMime);
                        shareIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
                        if (captionText != null && !captionText.trim().isEmpty()) {
                            shareIntent.putExtra(Intent.EXTRA_TEXT, captionText);
                        }
                        shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);

                        if (targetPkg != null && isPackageInstalled(targetPkg)) {
                            shareIntent.setPackage(targetPkg);
                            startActivity(shareIntent);
                        } else {
                            Intent chooser = Intent.createChooser(shareIntent, "Share CubeRush Video");
                            chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                            startActivity(chooser);
                        }
                    } catch (Exception e) {
                        try {
                            Intent fallback = new Intent(Intent.ACTION_SEND);
                            fallback.setType(safeMime);
                            fallback.putExtra(Intent.EXTRA_STREAM, contentUri);
                            if (captionText != null && !captionText.trim().isEmpty()) {
                                fallback.putExtra(Intent.EXTRA_TEXT, captionText);
                            }
                            fallback.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                            startActivity(Intent.createChooser(fallback, "Share CubeRush Video"));
                        } catch (Exception ignored) {
                            Toast.makeText(MainActivity.this, "Could not open share menu.", Toast.LENGTH_SHORT).show();
                        }
                    }
                });
                return true;
            } catch (Exception ignored) {
                return false;
            }
        }
    }
}
