package si.avoado.noah.participant;

import android.Manifest;
import android.app.Activity;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.service.quicksettings.TileService;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import org.json.JSONException;
import org.json.JSONObject;

public final class SharingActivity extends Activity {
    static final String SHARING_PAGE = "/noah/shared-compute";
    private SharedPreferences prefs;
    private WebView noah;
    private final SharedPreferences.OnSharedPreferenceChangeListener refresh = (settings, key) -> {
        if (noah != null && showingControls()) {
            noah.evaluateJavascript("window.dispatchEvent(new Event('noah-android-sharing'))", null);
        }
    };

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        prefs = getSharedPreferences(SharingService.PREFS, MODE_PRIVATE);
        noah = new WebView(this);
        noah.getSettings().setJavaScriptEnabled(true);
        noah.getSettings().setDomStorageEnabled(true);
        noah.getSettings().setAllowFileAccess(false);
        noah.getSettings().setAllowContentAccess(false);
        noah.setOnApplyWindowInsetsListener((view, insets) -> {
            android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars());
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            return WindowInsets.CONSUMED;
        });
        noah.addJavascriptInterface(new Controls(), "NoahAndroidSharing");
        noah.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (SharingService.allowedOrigin(url)) return false;
                if (request.isForMainFrame() && "https".equals(url.getScheme())) {
                    startActivity(new Intent(Intent.ACTION_VIEW, url));
                }
                return true;
            }
        });
        setContentView(noah);
        noah.loadUrl(SharingBuild.ORIGIN + SHARING_PAGE + "#pool-join");
    }

    @Override protected void onStart() {
        super.onStart();
        prefs.registerOnSharedPreferenceChangeListener(refresh);
        if (prefs.getBoolean(SharingService.ENABLED, false)) {
            startForegroundService(new Intent(this, SharingService.class));
        }
    }

    @Override protected void onStop() {
        prefs.unregisterOnSharedPreferenceChangeListener(refresh);
        super.onStop();
    }

    @Override protected void onDestroy() {
        noah.removeJavascriptInterface("NoahAndroidSharing");
        noah.destroy();
        noah = null;
        super.onDestroy();
    }

    @Override public void onBackPressed() {
        if (noah != null && noah.canGoBack()) noah.goBack();
        else super.onBackPressed();
    }

    private boolean showingControls() {
        String current = noah == null ? null : noah.getUrl();
        if (current == null) return false;
        Uri url = Uri.parse(current);
        return SharingService.allowedOrigin(url) && SHARING_PAGE.equals(url.getPath());
    }

    public final class Controls {
        @JavascriptInterface public String state() {
            try {
                return new JSONObject().put("enabled", prefs.getBoolean(SharingService.ENABLED, false))
                    .put("status", prefs.getString(SharingService.STATUS, "オフ"))
                    .put("passed", prefs.getInt(SharingService.PASSED, 0))
                    .put("earned", prefs.getInt(SharingService.EARNED, 0)).toString();
            } catch (JSONException error) {
                return "{}";
            }
        }

        @JavascriptInterface public void setEnabled(boolean enabled) {
            runOnUiThread(() -> {
                if (hasWindowFocus() && showingControls()) SharingActivity.setEnabled(SharingActivity.this, enabled);
            });
        }

        @JavascriptInterface public void batterySettings() {
            runOnUiThread(() -> {
                if (!hasWindowFocus() || !showingControls()) return;
                String permission = Manifest.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS;
                if (checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED) {
                    startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName())));
                } else {
                    startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
                }
            });
        }
    }

    static void setEnabled(Context context, boolean enabled) {
        SharedPreferences prefs = context.getSharedPreferences(SharingService.PREFS, MODE_PRIVATE);
        prefs.edit().putBoolean(SharingService.ENABLED, enabled)
            .putString(SharingService.STATUS, enabled ? "待機中。画面を消すと3分後に開始します。" : "オフ").apply();
        Intent service = new Intent(context, SharingService.class);
        if (enabled) {
            try {
                context.startForegroundService(service);
            } catch (IllegalStateException failure) {
                prefs.edit().putBoolean(SharingService.ENABLED, false).apply();
                context.startActivity(new Intent(context, SharingActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                return;
            }
            if (context instanceof Activity && Build.VERSION.SDK_INT >= 33 &&
                    context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED &&
                    !prefs.getBoolean("sharing.notificationAsked", false)) {
                prefs.edit().putBoolean("sharing.notificationAsked", true).apply();
                ((Activity) context).requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 172);
            }
        } else {
            try { context.startService(service.setAction(SharingService.STOP)); }
            catch (IllegalStateException ignored) { context.stopService(service); }
        }
        TileService.requestListeningState(context, new ComponentName(context, SharingTile.class));
    }
}
