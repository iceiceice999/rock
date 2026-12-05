package si.avoado.noah.autofill.test;

import android.app.Activity;
import android.graphics.Insets;
import android.os.Bundle;
import android.text.InputType;
import android.view.View;
import android.view.WindowInsets;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;

public final class RegistrationActivity extends Activity {
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        LinearLayout fields = new LinearLayout(this);
        fields.setOrientation(LinearLayout.VERTICAL);
        fields.setFocusableInTouchMode(true);
        fields.setOnApplyWindowInsetsListener((view, windowInsets) -> {
            Insets insets = windowInsets.getInsets(WindowInsets.Type.systemBars());
            view.setPadding(insets.left, insets.top, insets.right, insets.bottom);
            return windowInsets;
        });
        TextView title = new TextView(this);
        title.setText("登録欄の自動入力テスト");
        title.setTextSize(24);
        fields.addView(title);
        field(fields, "メール", View.AUTOFILL_HINT_EMAIL_ADDRESS,
            InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS);
        field(fields, "電話番号", View.AUTOFILL_HINT_PHONE, InputType.TYPE_CLASS_PHONE);
        field(fields, "パスワード", View.AUTOFILL_HINT_PASSWORD,
            InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        setContentView(fields);
        fields.requestFocus();
    }

    private void field(LinearLayout fields, String title, String hint, int inputType) {
        EditText input = new EditText(this);
        input.setId(View.generateViewId());
        input.setHint(title);
        input.setInputType(inputType);
        input.setAutofillHints(hint);
        fields.addView(input);
    }
}
