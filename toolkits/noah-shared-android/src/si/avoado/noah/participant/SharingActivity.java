package si.avoado.noah.participant;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.ViewGroup;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.*;

public final class SharingActivity extends Activity {
    // Same dark palette as Noah's service shell.
    private static final int PAPER = 0xff080808, INK = 0xfff4f4f5, MUTED = 0xffb6b6c0,
        PANEL = 0xff171719, LINE = 0xff3b3b41, ACCENT = 0xffffb779;
    private SharedPreferences prefs;
    private TextView state, counts;
    private Switch toggle;
    private Button home, sharing;
    private LinearLayout root;
    private WebView noah;
    private LinearLayout settings;
    private final SharedPreferences.OnSharedPreferenceChangeListener render = (p, key) -> refresh();

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        prefs = getSharedPreferences(SharingService.PREFS, MODE_PRIVATE);
        getWindow().setStatusBarColor(PAPER);
        getWindow().setNavigationBarColor(PAPER);
        root = column(18);
        root.setBackgroundColor(PAPER);
        root.setOnApplyWindowInsetsListener((view, windowInsets) -> {
            android.graphics.Insets bars = windowInsets.getInsets(android.view.WindowInsets.Type.systemBars());
            int inset = dp(18);
            view.setPadding(inset + bars.left, inset + bars.top, inset + bars.right, inset + bars.bottom);
            return windowInsets;
        });
        setContentView(root);
        root.post(() -> {
            android.view.WindowInsetsController bars = root.getWindowInsetsController();
            if (bars != null) bars.setSystemBarsAppearance(0,
                android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS |
                android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS);
        });
        LinearLayout brand = new LinearLayout(this);
        brand.setGravity(android.view.Gravity.CENTER_VERTICAL);
        ImageView mark = new ImageView(this);
        try (java.io.InputStream icon = getAssets().open("noah-brand.png")) {
            mark.setImageDrawable(android.graphics.drawable.Drawable.createFromStream(icon, null));
        } catch (java.io.IOException ignored) { /* The wordmark remains visible. */ }
        brand.addView(mark, new LinearLayout.LayoutParams(dp(32), dp(32)));
        TextView wordmark = text("Noah", 23, INK, true);
        wordmark.setPadding(dp(8), 0, 0, 0);
        brand.addView(wordmark);
        root.addView(brand, new LinearLayout.LayoutParams(-1, dp(48)));
        LinearLayout tabs = new LinearLayout(this);
        root.addView(tabs);
        home = button("Noah");
        sharing = button("計算共有");
        tabs.addView(home, new LinearLayout.LayoutParams(0, dp(54), 1));
        tabs.addView(sharing, new LinearLayout.LayoutParams(0, dp(54), 1));
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        root.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));
        settings = column(0);
        scroll.addView(settings);
        settings.addView(text("計算共有", 26, INK, true));
        settings.addView(text("画面を消して3分後、条件がそろうと他の利用者がNoahに依頼した仕事を計算します。", 16, MUTED, false));
        LinearLayout statusCard = column(14);
        statusCard.setBackground(surface(PANEL, LINE));
        settings.addView(statusCard, new LinearLayout.LayoutParams(-1, -2));
        toggle = new Switch(this);
        toggle.setText("この端末の計算共有");
        toggle.setTextColor(INK);
        toggle.setTextSize(16);
        toggle.setThumbTintList(android.content.res.ColorStateList.valueOf(ACCENT));
        toggle.setTrackTintList(android.content.res.ColorStateList.valueOf(0xff685342));
        toggle.setOnClickListener(v -> setEnabled(this, toggle.isChecked()));
        statusCard.addView(toggle, new LinearLayout.LayoutParams(-1, dp(48)));
        state = text("", 15, INK, true);
        statusCard.addView(state);
        counts = text("", 15, MUTED, false);
        statusCard.addView(counts);
        Button results = button("Noahで依頼・成果を見る");
        results.setOnClickListener(v -> showNoah("/noah/shared-compute"));
        settings.addView(results, new LinearLayout.LayoutParams(-1, dp(50)));
        Button battery = button("電池の最適化設定");
        battery.setOnClickListener(v -> {
            String permission = Manifest.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS;
            if (checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED) {
                startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName())));
            } else {
                startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
            }
        });
        settings.addView(battery);
        settings.addView(text("Androidで従量制に設定されていない回線を使います。画面を点けるか、共有をオフにすると停止します。", 14, MUTED, false));
        home.setOnClickListener(v -> showNoah("/noah"));
        sharing.setOnClickListener(v -> {
            if (noah != null) noah.setVisibility(android.view.View.GONE);
            scroll.setVisibility(android.view.View.VISIBLE);
            selectTab(true);
            refresh();
        });
        selectTab(true);
        refresh();
    }

    private void showNoah(String path) {
        if (noah == null) {
            noah = new WebView(this);
            noah.setBackgroundColor(PAPER);
            noah.getSettings().setJavaScriptEnabled(true);
            noah.getSettings().setDomStorageEnabled(true);
            noah.getSettings().setAllowFileAccess(false);
            noah.getSettings().setAllowContentAccess(false);
            noah.setWebViewClient(new WebViewClient() {
                @Override public boolean shouldOverrideUrlLoading(WebView view, android.webkit.WebResourceRequest request) {
                    return !"https".equals(request.getUrl().getScheme()) &&
                        !SharingService.allowedOrigin(request.getUrl());
                }
            });
            root.addView(noah, new LinearLayout.LayoutParams(-1, 0, 1));
        }
        ((android.view.View) settings.getParent()).setVisibility(android.view.View.GONE);
        noah.setVisibility(android.view.View.VISIBLE);
        selectTab(false);
        noah.loadUrl(SharingBuild.ORIGIN + path);
    }

    private void selectTab(boolean controls) {
        sharing.setSelected(controls);
        home.setSelected(!controls);
        sharing.setTextColor(controls ? ACCENT : MUTED);
        home.setTextColor(controls ? MUTED : ACCENT);
    }

    @Override protected void onStart() {
        super.onStart();
        prefs.registerOnSharedPreferenceChangeListener(render);
        refresh();
    }

    @Override protected void onStop() {
        prefs.unregisterOnSharedPreferenceChangeListener(render);
        super.onStop();
    }

    @Override protected void onDestroy() {
        if (noah != null) { ((ViewGroup) noah.getParent()).removeView(noah); noah.destroy(); }
        super.onDestroy();
    }

    static void setEnabled(android.content.Context context, boolean enabled) {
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
        android.service.quicksettings.TileService.requestListeningState(context,
            new android.content.ComponentName(context, SharingTile.class));
    }

    private void refresh() {
        boolean enabled = prefs.getBoolean(SharingService.ENABLED, false);
        if (state == null) return;
        state.setText(enabled ? prefs.getString(SharingService.STATUS, "待機中") : "共有はオフ");
        counts.setText("この端末の合格  " + prefs.getInt(SharingService.PASSED, 0) + " 件\n今月ためた枠  " + prefs.getInt(SharingService.EARNED, 0));
        toggle.setChecked(enabled);
    }

    private int dp(int value) { return Math.round(getResources().getDisplayMetrics().density * value); }

    private LinearLayout column(int inset) {
        LinearLayout view = new LinearLayout(this);
        view.setOrientation(LinearLayout.VERTICAL);
        view.setPadding(dp(inset), dp(inset), dp(inset), dp(inset));
        return view;
    }

    private TextView text(String value, int size, int color, boolean bold) {
        TextView view = new TextView(this);
        view.setText(value);
        view.setTextSize(size);
        view.setTextColor(color);
        view.setPadding(0, dp(9), 0, dp(9));
        if (bold) view.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        return view;
    }

    private GradientDrawable surface(int fill, int border) {
        GradientDrawable background = new GradientDrawable();
        background.setColor(fill);
        background.setCornerRadius(dp(12));
        background.setStroke(dp(1), border);
        return background;
    }

    private Button button(String name) {
        Button view = new Button(this);
        view.setText(name);
        view.setAllCaps(false);
        view.setMinHeight(dp(48));
        view.setBackgroundTintList(android.content.res.ColorStateList.valueOf(PANEL));
        view.setTextColor(INK);
        return view;
    }
}
