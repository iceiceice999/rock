package si.avoado.noah.autofill;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.os.Bundle;
import android.service.autofill.Dataset;
import android.view.autofill.AutofillId;
import android.view.autofill.AutofillManager;
import android.view.autofill.AutofillValue;
import android.widget.RemoteViews;

public final class ConfirmActivity extends Activity {
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        AutofillId id = getIntent().getParcelableExtra("id");
        String field = getIntent().getStringExtra("field");
        String destination = getIntent().getStringExtra("destination");
        String label = field == null ? null : CompanionAutofillService.label(field);
        if (id == null || label == null || destination == null) {
            finish();
            return;
        }
        new AlertDialog.Builder(this)
            .setTitle("相棒の" + label + "を入力")
            .setMessage("入力先\n" + destination)
            .setNegativeButton("キャンセル", (dialog, which) -> finish())
            .setPositiveButton("入力する", (dialog, which) -> read(id, field, label))
            .setOnCancelListener(dialog -> finish()).show();
    }

    private void read(AutofillId id, String field, String label) {
        new Thread(() -> {
            try {
                String value = new CompanionConnection(this).read(field);
                if (value.isEmpty()) throw new IllegalStateException();
                runOnUiThread(() -> {
                    if (isFinishing()) return;
                    RemoteViews row = new RemoteViews(getPackageName(), android.R.layout.simple_list_item_1);
                    row.setTextViewText(android.R.id.text1, "Noahで" + label + "を入力");
                    Dataset dataset = new Dataset.Builder(row).setValue(id, AutofillValue.forText(value)).build();
                    setResult(RESULT_OK, new Intent().putExtra(AutofillManager.EXTRA_AUTHENTICATION_RESULT, dataset));
                    finish();
                });
            } catch (Exception error) {
                runOnUiThread(() -> {
                    if (!isFinishing()) new AlertDialog.Builder(this)
                        .setMessage("入力できませんでした。相棒との接続と登録情報の再利用を確認してください。")
                        .setPositiveButton("閉じる", (dialog, which) -> finish())
                        .setOnCancelListener(dialog -> finish()).show();
                });
            }
        }).start();
    }
}
