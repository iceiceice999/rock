package si.avoado.eve;

import android.app.Activity;
import android.app.AlertDialog;
import android.appwidget.AppWidgetManager;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;
import android.widget.Toast;

public final class EveActivity extends Activity {
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        SharedPreferences settings = getPreferences(MODE_PRIVATE);
        AppWidgetManager widgets = AppWidgetManager.getInstance(this);
        ComponentName provider = new ComponentName(this, TalkWidget.class);
        if (settings.getBoolean("asked", false) || widgets.getAppWidgetIds(provider).length > 0) {
            openEve();
            return;
        }
        boolean pin = widgets.isRequestPinAppWidgetSupported();
        AlertDialog.Builder dialog = new AlertDialog.Builder(this)
            .setTitle("Eveに話す")
            .setMessage("通常のアイコンで相談を開きます。音声用のウィジェットはホーム画面のウィジェット一覧からも追加できます。初回はウィジェットを押し、音声入力の設定をオンにしてください。")
            .setNegativeButton("Eveを開く", (d, which) -> {
                settings.edit().putBoolean("asked", true).apply();
                openEve();
            })
            .setOnCancelListener(d -> finish());
        if (pin) dialog.setPositiveButton("ホーム画面に追加", (d, which) -> {
            if (widgets.requestPinAppWidget(provider, null, null)) {
                settings.edit().putBoolean("asked", true).apply();
                finish();
            } else {
                Toast.makeText(this, "ホーム画面のウィジェット一覧から追加してください", Toast.LENGTH_LONG).show();
                openEve();
            }
        });
        dialog.show();
    }

    private void openEve() {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(TalkWidget.HOME)));
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "ブラウザを設定してください", Toast.LENGTH_LONG).show();
        }
        finish();
    }
}
