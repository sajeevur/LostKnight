package com.sajeevur.lostknight;

import android.app.Activity;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.view.Display;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Collections;

public class MainActivity extends Activity {
    private static final String BACK =
        "(function(){var q=function(s){return document.querySelector(s)};"
            + "if(!q('#pick').hidden){q('#pick-back').click();return 'stay'}"
            + "if(!q('#menu').hidden){q('#resume').click();return 'stay'}"
            + "if(!q('#title').hidden||q('#hud').hidden)return 'exit';"
            + "var o={pointerId:99,pointerType:'touch',bubbles:true};"
            + "q('[data-act=pause]').dispatchEvent(new PointerEvent('pointerdown',o));"
            + "window.dispatchEvent(new PointerEvent('pointerup',o));return 'stay'})()";

    private static final String HOST = "appassets.androidplatform.net";

    private WebView web;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams params = getWindow().getAttributes();
            params.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(params);
        }
        if (power().isSustainedPerformanceModeSupported()) getWindow().setSustainedPerformanceMode(true);
        preferMode(60);
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(11, 13, 16));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setTextZoom(100);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        web.setWebViewClient(new Files());
        web.addJavascriptInterface(new Screen(), "LostKnightScreen");
        setContentView(web);
        web.loadUrl("https://" + HOST + "/index.html");
    }

    @Override
    public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) hideBars();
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
        web.destroy();
        super.onDestroy();
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        web.evaluateJavascript(BACK, result -> {
            if (!"\"stay\"".equals(result)) finish();
        });
    }

    @SuppressWarnings("deprecation")
    private Display screen() {
        return getWindowManager().getDefaultDisplay();
    }

    private PowerManager power() {
        return getSystemService(PowerManager.class);
    }

    private void preferMode(int hz) {
        Display.Mode current = screen().getMode();
        float best = Float.MAX_VALUE;
        int id = 0;
        for (Display.Mode mode : screen().getSupportedModes()) {
            if (hz == 0 || mode.getPhysicalWidth() != current.getPhysicalWidth() || mode.getPhysicalHeight() != current.getPhysicalHeight()) continue;
            float gap = Math.abs(mode.getRefreshRate() - hz);
            if (gap < best) {
                best = gap;
                id = mode.getModeId();
            }
        }
        WindowManager.LayoutParams params = getWindow().getAttributes();
        params.preferredDisplayModeId = id;
        getWindow().setAttributes(params);
    }

    private final class Files extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (!HOST.equals(uri.getHost()) || uri.getPath() == null) return missing();
            String path = uri.getPath().substring(1);
            try {
                return new WebResourceResponse(typeOf(path), path.endsWith(".html") ? "UTF-8" : null, getAssets().open(path));
            } catch (IOException e) {
                return missing();
            }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return !HOST.equals(request.getUrl().getHost());
        }

        private WebResourceResponse missing() {
            return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
        }

        private String typeOf(String path) {
            if (path.endsWith(".html")) return "text/html";
            if (path.endsWith(".webp")) return "image/webp";
            if (path.endsWith(".jpg")) return "image/jpeg";
            if (path.endsWith(".json")) return "application/json";
            return "application/octet-stream";
        }
    }

    private final class Screen {
        @JavascriptInterface
        public float refreshRate() {
            return screen().getRefreshRate();
        }

        @JavascriptInterface
        public float maxRefreshRate() {
            Display.Mode current = screen().getMode();
            float best = current.getRefreshRate();
            for (Display.Mode mode : screen().getSupportedModes()) {
                if (mode.getPhysicalWidth() == current.getPhysicalWidth() && mode.getPhysicalHeight() == current.getPhysicalHeight()) {
                    best = Math.max(best, mode.getRefreshRate());
                }
            }
            return best;
        }

        @JavascriptInterface
        public void preferRate(int hz) {
            runOnUiThread(() -> preferMode(hz));
        }

        @JavascriptInterface
        public int heat() {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return 0;
            int status = power().getCurrentThermalStatus();
            float headroom = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R ? power().getThermalHeadroom(10) : Float.NaN;
            if (status >= PowerManager.THERMAL_STATUS_SEVERE) return 3;
            if (status == PowerManager.THERMAL_STATUS_MODERATE || headroom >= 0.95f) return 2;
            if (status == PowerManager.THERMAL_STATUS_LIGHT || headroom >= 0.85f) return 1;
            return 0;
        }
    }

    @SuppressWarnings("deprecation")
    private void hideBars() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController bars = getWindow().getInsetsController();
            if (bars == null) return;
            bars.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            bars.hide(WindowInsets.Type.systemBars());
        } else {
            getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
    }
}
