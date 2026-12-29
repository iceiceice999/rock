package si.avoado.eve;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.widget.RemoteViews;

public final class TalkWidget extends AppWidgetProvider {
    static final String HOME = "https://avoado.si/noah/engineering";

    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        Intent voice = new Intent(Intent.ACTION_VIEW, Uri.parse(HOME + "?eveVoice=1"));
        PendingIntent open = PendingIntent.getActivity(context, 1, voice, PendingIntent.FLAG_IMMUTABLE);
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.talk);
        views.setOnClickPendingIntent(R.id.talk, open);
        manager.updateAppWidget(ids, views);
    }
}
