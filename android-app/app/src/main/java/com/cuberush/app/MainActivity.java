package com.cuberush.app;

import android.annotation.SuppressLint;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.webkit.WebViewAssetLoader;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

public class MainActivity extends AppCompatActivity {

    private static final String APP_ORIGIN_HOST = "appassets.androidplatform.net";
    private static final String APP_ENTRY_URL = "https://" + APP_ORIGIN_HOST + "/assets/www/index.html";
    private static final String PKG_YOUTUBE = "com.google.android.youtube";
    private static final String PKG_FACEBOOK = "com.facebook.katana";
    private static final String PKG_INSTAGRAM = "com.instagram.android";

    private WebView webView;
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
        final WebViewAssetLoader assetLoader = new WebViewAssetLoader.Builder()
                .setDomain(APP_ORIGIN_HOST)
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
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
        webView.setWebChromeClient(new WebChromeClient());
        webView.addJavascriptInterface(new CubeRushBridge(), "CubeRushAndroid");

        webView.setWebViewClient(new WebViewClient() {
            @Nullable
            @Override
            public WebResourceResponse shouldInterceptRequest(
                    @NonNull WebView view,
                    @NonNull WebResourceRequest request
            ) {
                Uri uri = request.getUrl();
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
                return assetLoader.shouldInterceptRequest(uri);
            }

            @Override
            public boolean shouldOverrideUrlLoading(
                    @NonNull WebView view,
                    @NonNull WebResourceRequest request
            ) {
                Uri uri = request.getUrl();
                String host = uri.getHost();
                if (APP_ORIGIN_HOST.equals(host)) {
                    return false;
                }
                String scheme = uri.getScheme();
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
    }

    @Override
    protected void onPause() {
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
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

    private class CubeRushBridge {

        @JavascriptInterface
        public boolean isAndroidApp() {
            return true;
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
