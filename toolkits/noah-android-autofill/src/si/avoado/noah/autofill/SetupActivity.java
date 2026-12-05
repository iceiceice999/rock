package si.avoado.noah.autofill;

import android.app.Activity;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Insets;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.accessibility.AccessibilityNodeInfo;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageButton;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.Switch;
import android.widget.TextView;

public final class SetupActivity extends Activity {
    private static final int PHOTO_SURFACE = 0xff211b19;
    private static final int PROFILE_SURFACE = 0xfffdfcfa;
    private CompanionConnection connection;
    private ImageButton power;
    private TextView status;
    private FrameLayout root;
    private FrameLayout management;
    private LinearLayout onboarding;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        connection = new CompanionConnection(this);
        root = new FrameLayout(this);
        root.setOnApplyWindowInsetsListener((view, windowInsets) -> {
            Insets insets = windowInsets.getInsets(WindowInsets.Type.systemBars());
            view.setPadding(insets.left, insets.top, insets.right, insets.bottom);
            return windowInsets;
        });
        makeManagement();
        setContentView(root);
        setProfileAppearance(false);
        render();
    }

    private void makeManagement() {
        management = new FrameLayout(this);
        root.addView(management, new FrameLayout.LayoutParams(-1, -1));
        ImageView photo = new ImageView(this);
        photo.setImageResource(R.drawable.connection_background);
        photo.setScaleType(ImageView.ScaleType.CENTER_CROP);
        photo.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        photo.setForeground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
            new int[] {0x33211b19, 0x00211b19, 0xf2211b19}));
        management.addView(photo, new FrameLayout.LayoutParams(-1, -1));
        power = new ImageButton(this);
        power.setImageResource(R.drawable.noah_logo);
        power.setScaleType(ImageView.ScaleType.FIT_CENTER);
        power.setPadding(dp(21), dp(21), dp(21), dp(21));
        power.setContentDescription("相棒との接続");
        power.setOnClickListener(button -> toggle());
        power.setAccessibilityDelegate(new View.AccessibilityDelegate() {
            @Override public void onInitializeAccessibilityNodeInfo(View host, AccessibilityNodeInfo info) {
                super.onInitializeAccessibilityNodeInfo(host, info);
                info.setClassName(Switch.class.getName());
                info.setCheckable(true);
                info.setChecked(connection.connected());
            }
        });
        management.addView(power, new FrameLayout.LayoutParams(dp(116), dp(116), Gravity.CENTER));
        status = new TextView(this);
        status.setGravity(Gravity.CENTER);
        status.setTextColor(0xffffffff);
        status.setTextSize(15);
        status.setPadding(dp(12), dp(6), dp(12), dp(6));
        GradientDrawable caption = new GradientDrawable();
        caption.setColor(0xeb211b19);
        caption.setCornerRadius(dp(8));
        status.setBackground(caption);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        FrameLayout.LayoutParams statusPosition = new FrameLayout.LayoutParams(-2, -2, Gravity.CENTER);
        statusPosition.setMargins(dp(20), 0, dp(20), 0);
        status.setTranslationY(dp(82));
        management.addView(status, statusPosition);

        LinearLayout actions = new LinearLayout(this);
        actions.setOrientation(LinearLayout.VERTICAL);
        actions.setGravity(Gravity.CENTER_HORIZONTAL);
        Button profile = new Button(this, null, android.R.attr.borderlessButtonStyle);
        profile.setText("相棒の登録情報を開く");
        profile.setTextColor(0xffffffff);
        profile.setOnClickListener(button -> showProfile());
        actions.addView(profile, new LinearLayout.LayoutParams(-1, -2));
        Button enable = new Button(this, null, android.R.attr.borderlessButtonStyle);
        enable.setText("Androidの自動入力設定");
        enable.setTextColor(0xffffffff);
        enable.setAllCaps(false);
        enable.setOnClickListener(button -> startActivity(new Intent(
            Settings.ACTION_REQUEST_SET_AUTOFILL_SERVICE, Uri.parse("package:" + getPackageName()))));
        actions.addView(enable, new LinearLayout.LayoutParams(-1, -2));
        FrameLayout.LayoutParams actionsPosition = new FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM);
        actionsPosition.setMargins(dp(20), 0, dp(20), dp(12));
        management.addView(actions, actionsPosition);
    }

    private void showProfile() {
        if (onboarding == null) {
            onboarding = new LinearLayout(this);
            onboarding.setOrientation(LinearLayout.VERTICAL);
            Button back = new Button(this, null, android.R.attr.borderlessButtonStyle);
            back.setText("接続画面に戻る");
            back.setOnClickListener(button -> {
                onboarding.setVisibility(View.GONE);
                management.setVisibility(View.VISIBLE);
                setProfileAppearance(false);
            });
            onboarding.addView(back);
            WebView web = makeWebView();
            onboarding.addView(web, new LinearLayout.LayoutParams(-1, 0, 1));
            root.addView(onboarding, new FrameLayout.LayoutParams(-1, -1));
            web.loadUrl(CompanionConnection.ORIGIN + "/noah");
        }
        management.setVisibility(View.GONE);
        onboarding.setVisibility(View.VISIBLE);
        setProfileAppearance(true);
    }

    private void setProfileAppearance(boolean showingProfile) {
        root.setBackgroundColor(showingProfile ? PROFILE_SURFACE : PHOTO_SURFACE);
        int lightBars = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS |
            WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
        getWindow().getInsetsController().setSystemBarsAppearance(showingProfile ? lightBars : 0, lightBars);
    }

    private WebView makeWebView() {
        WebView view = new WebView(this);
        view.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        view.getSettings().setJavaScriptEnabled(true);
        view.getSettings().setDomStorageEnabled(true);
        view.getSettings().setAllowFileAccess(false);
        view.getSettings().setAllowContentAccess(false);
        CookieManager.getInstance().setAcceptThirdPartyCookies(view, false);
        view.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView web, WebResourceRequest request) {
                Uri uri = request.getUrl();
                boolean atNoah = "https".equals(uri.getScheme()) && "avoado.si".equals(uri.getHost())
                    && (uri.getPort() == -1 || uri.getPort() == 443);
                return request.isForMainFrame() && !atNoah;
            }
        });
        return view;
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private void render() {
        boolean connected = connection.connected();
        GradientDrawable circle = new GradientDrawable();
        circle.setShape(GradientDrawable.OVAL);
        circle.setColor(connected ? 0xfffff3e8 : 0xfff5f1ed);
        if (connected) circle.setStroke(dp(4), 0xffa14206);
        else circle.setStroke(dp(3), 0xff8c8177, dp(8), dp(6));
        power.setBackground(new RippleDrawable(ColorStateList.valueOf(0x25923c05), circle, null));
        power.setStateDescription(connected ? "接続中" : "未接続");
        status.setText(connected ? "接続中" : "未接続");
        power.setEnabled(true);
    }

    private void toggle() {
        if (connection.connected()) {
            try {
                connection.disconnect();
                render();
            } catch (IllegalStateException error) {
                status.setText("接続を解除できませんでした。");
            }
            return;
        }
        String cookie = CookieManager.getInstance().getCookie(CompanionConnection.PROFILE);
        if (cookie == null || cookie.isEmpty()) {
            showProfile();
            return;
        }
        power.setEnabled(false);
        status.setText("接続中…");
        new Thread(() -> {
            try {
                connection.connect(cookie);
                runOnUiThread(this::render);
            } catch (Exception error) {
                runOnUiThread(() -> {
                    render();
                    status.setText("相棒に登録情報を保存し、再利用をオンにしてください。");
                });
            }
        }).start();
    }
}
