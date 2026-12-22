package com.cuberush.app;

import android.annotation.SuppressLint;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.view.View;
import android.view.animation.DecelerateInterpolator;
import android.view.animation.OvershootInterpolator;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.ImageView;
import android.widget.TextView;
import android.widget.Toast;

import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.FileProvider;
import androidx.core.splashscreen.SplashScreen;
import androidx.webkit.WebViewAssetLoader;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;

public class MainActivity extends AppCompatActivity {

    private static final String APP_ORIGIN_HOST = "appassets.androidplatform.net";
    private static final String APP_ENTRY_URL = "https://" + APP_ORIGIN_HOST + "/assets/www/index.html";
    private static final String PKG_YOUTUBE = "com.google.android.youtube";
    private static final String PKG_FACEBOOK = "com.facebook.katana";
    private static final String PKG_INSTAGRAM = "com.instagram.android";

    private WebView webView;
    private View splashOverlay;
    private boolean splashDismissed = false;
    private long lastBackPressedMs = 0L;
    private final Handler handler = new Handler(Looper.getMainLooper());

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(@Nullable Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);

        webView = findViewById(R.id.webview);
        splashOverlay = findViewById(R.id.splash_overlay);
        ImageView logoView = findViewById(R.id.splash_logo_view);
        TextView titleView = findViewById(R.id.splash_title);
        TextView subtitleView = findViewById(R.id.splash_subtitle);

        // Native entrance animation for splash overlay
        logoView.setScaleX(0.55f);
        logoView.setScaleY(0.55f);
        logoView.setAlpha(0f);
        logoView.animate()
                .scaleX(1f)
                .scaleY(1f)
                .alpha(1f)
                .setDuration(680)
                .setInterpolator(new OvershootInterpolator(1.25f))
                .start();

        titleView.setTranslationY(24f);
        titleView.setAlpha(0f);
        titleView.animate()
                .translationY(0f)
                .alpha(1f)
                .setStartDelay(180)
                .setDuration(520)
                .setInterpolator(new DecelerateInterpolator())
                .start();

        subtitleView.setTranslationY(18f);
        subtitleView.setAlpha(0f);
        subtitleView.animate()
                .translationY(0f)
                .alpha(1f)
                .setStartDelay(280)
                .setDuration(520)
                .setInterpolator(new DecelerateInterpolator())
                .start();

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
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);

        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setWebChromeClient(new WebChromeClient());
        webView.addJavascriptInterface(new CubeRushBridge(), "CubeRushAndroid");

        webView.setWebViewClient(new WebViewClient() {
            @Nullable
            @Override
            public WebResourceResponse shouldInterceptRequest(
                    @NonNull WebView view,
                    @NonNull WebResourceRequest request
            ) {
                return assetLoader.shouldInterceptRequest(request.getUrl());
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
                // Allow Firebase Auth & Google Sign-In inside HTTPS browser/external handler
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

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                handler.postDelayed(MainActivity.this::dismissSplash, 380);
            }
        });

        // Safety fallback so splash never stays stuck
        handler.postDelayed(this::dismissSplash, 2600);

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

    private void dismissSplash() {
        if (splashDismissed || splashOverlay == null) return;
        splashDismissed = true;
        splashOverlay.animate()
                .alpha(0f)
                .scaleX(1.06f)
                .scaleY(1.06f)
                .setDuration(420)
                .setInterpolator(new DecelerateInterpolator())
                .withEndAction(() -> splashOverlay.setVisibility(View.GONE))
                .start();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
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

                // Clean old temp files inside confined cache directory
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
                        // Fall back to system share sheet if targeted package rejects the direct intent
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
