package si.avoado.noah.autofill;

import android.app.PendingIntent;
import android.app.assist.AssistStructure;
import android.content.Intent;
import android.os.CancellationSignal;
import android.service.autofill.AutofillService;
import android.service.autofill.Dataset;
import android.service.autofill.FillCallback;
import android.service.autofill.FillContext;
import android.service.autofill.FillRequest;
import android.service.autofill.FillResponse;
import android.service.autofill.SaveCallback;
import android.service.autofill.SaveRequest;
import android.util.Pair;
import android.view.View;
import android.view.autofill.AutofillValue;
import android.widget.RemoteViews;

import java.util.ArrayDeque;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicInteger;

public final class CompanionAutofillService extends AutofillService {
    private static final AtomicInteger REQUEST_ID = new AtomicInteger();

    @Override public void onFillRequest(FillRequest request, CancellationSignal cancel, FillCallback callback) {
        List<FillContext> contexts = request.getFillContexts();
        if (cancel.isCanceled()) return;
        if (contexts.isEmpty() || !new CompanionConnection(this).connected()) {
            callback.onSuccess(null);
            return;
        }
        AssistStructure structure = contexts.get(contexts.size() - 1).getStructure();
        if (structure.getActivityComponent() == null) {
            callback.onSuccess(null);
            return;
        }
        String app = structure.getActivityComponent().getPackageName();
        Match match = findField(structure);
        if (match == null || app.equals(getPackageName())) {
            callback.onSuccess(null);
            return;
        }
        Intent confirmation = new Intent(this, ConfirmActivity.class)
            .putExtra("id", match.node.getAutofillId())
            .putExtra("field", match.field)
            .putExtra("destination", match.site == null ? app : match.site + "\n" + app);
        PendingIntent pending = PendingIntent.getActivity(this, REQUEST_ID.incrementAndGet(), confirmation,
            PendingIntent.FLAG_ONE_SHOT | PendingIntent.FLAG_MUTABLE);
        RemoteViews row = presentation("Noahで" + label(match.field) + "を入れる");
        Dataset locked = new Dataset.Builder(row)
            .setValue(match.node.getAutofillId(), null)
            .setAuthentication(pending.getIntentSender()).build();
        if (!cancel.isCanceled()) callback.onSuccess(new FillResponse.Builder().addDataset(locked).build());
    }

    @Override public void onSaveRequest(SaveRequest request, SaveCallback callback) {
        callback.onSuccess();
    }

    RemoteViews presentation(String text) {
        RemoteViews row = new RemoteViews(getPackageName(), android.R.layout.simple_list_item_1);
        row.setTextViewText(android.R.id.text1, text);
        return row;
    }

    static String label(String field) {
        switch (field) {
            case "name": return "氏名";
            case "email": return "メール";
            case "phone": return "電話番号";
            case "address": return "住所";
            default: return null;
        }
    }

    private static final class Match {
        final AssistStructure.ViewNode node;
        final String field;
        final String site;

        Match(AssistStructure.ViewNode node, String field, String site) {
            this.node = node;
            this.field = field;
            this.site = site;
        }
    }

    private static final class Branch {
        final AssistStructure.ViewNode node;
        final boolean web;
        final String scheme;
        final String host;
        final boolean visible;

        Branch(AssistStructure.ViewNode node, Branch parent) {
            this.node = node;
            String domain = node.getWebDomain();
            web = domain != null || node.getHtmlInfo() != null || "android.webkit.WebView".contentEquals(
                node.getClassName() == null ? "" : node.getClassName()) || parent != null && parent.web;
            host = domain != null ? domain : parent == null ? null : parent.host;
            scheme = domain != null ? node.getWebScheme() : parent == null ? null : parent.scheme;
            visible = node.getVisibility() == View.VISIBLE && (parent == null || parent.visible);
        }
    }

    private static Match findField(AssistStructure structure) {
        ArrayDeque<Branch> queue = new ArrayDeque<>();
        for (int window = 0; window < structure.getWindowNodeCount(); window++) {
            queue.add(new Branch(structure.getWindowNodeAt(window).getRootViewNode(), null));
        }
        int visited = 0;
        while (!queue.isEmpty() && visited++ < 5000) {
            Branch branch = queue.remove();
            AssistStructure.ViewNode node = branch.node;
            if (!branch.visible) continue;
            if (node.isFocused() && node.getAutofillId() != null && node.getAutofillType() == View.AUTOFILL_TYPE_TEXT) {
                AutofillValue value = node.getAutofillValue();
                if (value != null && (!value.isText() || value.getTextValue().length() > 0)) return null;
                if (branch.web && (!"https".equals(branch.scheme) || branch.host == null ||
                        !branch.host.matches("[a-zA-Z0-9.-]{1,253}"))) return null;
                String field = field(node);
                if (field != null) return new Match(node, field, branch.web ? "https://" + branch.host : null);
            }
            for (int i = 0; i < node.getChildCount(); i++) queue.add(new Branch(node.getChildAt(i), branch));
        }
        return null;
    }

    private static String field(AssistStructure.ViewNode node) {
        int type = node.getInputType();
        int inputClass = type & android.text.InputType.TYPE_MASK_CLASS;
        int variation = type & android.text.InputType.TYPE_MASK_VARIATION;
        if ((inputClass == android.text.InputType.TYPE_CLASS_TEXT &&
            (variation == android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD ||
             variation == android.text.InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD ||
             variation == android.text.InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD)) ||
            (inputClass == android.text.InputType.TYPE_CLASS_NUMBER &&
             variation == android.text.InputType.TYPE_NUMBER_VARIATION_PASSWORD)) return null;
        String htmlType = "";
        String autocomplete = "";
        android.view.ViewStructure.HtmlInfo info = node.getHtmlInfo();
        if (info != null && info.getAttributes() != null) {
            for (Pair<String, String> attribute : info.getAttributes()) {
                if ("type".equalsIgnoreCase(attribute.first)) htmlType = normalize(attribute.second);
                if ("autocomplete".equalsIgnoreCase(attribute.first)) autocomplete = normalize(attribute.second);
            }
        }
        if ("password".equals(htmlType) || "hidden".equals(htmlType) || "off".equals(autocomplete)) return null;
        if (!autocomplete.isEmpty()) {
            String[] tokens = autocomplete.split("\\s+");
            if (!"on".equals(autocomplete)) return hint(tokens[tokens.length - 1]);
        }
        String[] hints = node.getAutofillHints();
        if (hints != null && hints.length > 0) {
            String selected = null;
            for (String value : hints) {
                String candidate = hint(normalize(value));
                if (candidate == null || selected != null && !selected.equals(candidate)) return null;
                selected = candidate;
            }
            return selected;
        }
        if ("email".equals(htmlType) || inputClass == android.text.InputType.TYPE_CLASS_TEXT &&
            (variation == android.text.InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS ||
             variation == android.text.InputType.TYPE_TEXT_VARIATION_WEB_EMAIL_ADDRESS)) return "email";
        if ("tel".equals(htmlType) || inputClass == android.text.InputType.TYPE_CLASS_PHONE) return "phone";
        return null;
    }

    private static String normalize(String value) {
        return value == null ? "" : value.trim().toLowerCase(Locale.ROOT);
    }

    static String hint(String value) {
        switch (value) {
            case "name": case "personname": return "name";
            case "email": case "emailaddress": return "email";
            case "tel": case "phone": case "phonenumber": return "phone";
            case "street-address": case "postaladdress": return "address";
            default: return null;
        }
    }
}
