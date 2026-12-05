package si.avoado.noah.autofill;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.graphics.Insets;
import android.view.WindowInsets;
import android.provider.Settings;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

public final class SetupActivity extends Activity {
    private CompanionConnection connection;
    private Button power;
    private TextView status;
    private WebView web;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        connection = new CompanionConnection(this);
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setOnApplyWindowInsetsListener((view, windowInsets) -> {
            Insets insets = windowInsets.getInsets(WindowInsets.Type.systemBars());
            view.setPadding(insets.left, insets.top, insets.right, insets.bottom);
            return windowInsets;
        });
        status = new TextView(this);
        layout.addView(status);
        power = new Button(this);
        power.setOnClickListener(button -> toggle());
        layout.addView(power);
        Button enable = new Button(this);
        enable.setText("Androidの自動入力設定を開く");
        enable.setOnClickListener(button -> startActivity(new Intent(
            Settings.ACTION_REQUEST_SET_AUTOFILL_SERVICE, Uri.parse("package:" + getPackageName()))));
        layout.addView(enable);
        web = new WebView(this);
        web.setImportantForAutofill(WebView.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return request.isForMainFrame() && !atNoah(request.getUrl());
            }
        });
        layout.addView(web, new LinearLayout.LayoutParams(-1, 0, 1));
        setContentView(layout);
        render();
        web.loadUrl(CompanionConnection.ORIGIN + "/noah");
    }

    private static boolean atNoah(Uri uri) {
        return "https".equals(uri.getScheme()) && "avoado.si".equals(uri.getHost())
            && (uri.getPort() == -1 || uri.getPort() == 443);
    }

    private void render() {
        power.setText(connection.connected() ? "相棒との接続を解除" : "相棒と接続");
        status.setText(connection.connected() ? "接続中" : "下のNoahで相棒を迎え、登録情報を保存して接続してください。");
        power.setEnabled(true);
    }

    private void toggle() {
        if (connection.connected()) {
            try { connection.disconnect(); render(); }
            catch (IllegalStateException error) { status.setText("接続を解除できませんでした。"); }
            return;
        }
        String page = web.getUrl();
        if (page == null || !atNoah(Uri.parse(page))) return;
        String cookie = CookieManager.getInstance().getCookie(CompanionConnection.PROFILE);
        power.setEnabled(false);
        new Thread(() -> {
            try {
                connection.connect(cookie);
                runOnUiThread(this::render);
            } catch (Exception error) {
                runOnUiThread(() -> {
                    render();
                    status.setText("接続できませんでした。相棒に登録情報を保存し、再利用をオンにしてください。");
                });
            }
        }).start();
    }
}
