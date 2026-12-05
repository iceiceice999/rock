package si.avoado.noah.participant;

import android.content.Context;
import android.service.quicksettings.Tile;
import android.service.quicksettings.TileService;

public final class SharingTile extends TileService {
    @Override public void onStartListening() {
        super.onStartListening();
        Tile tile = getQsTile();
        if (tile == null) return;
        tile.setState(enabled() ? Tile.STATE_ACTIVE : Tile.STATE_INACTIVE);
        tile.setSubtitle(enabled() ? "オン" : "オフ");
        tile.updateTile();
    }

    @Override public void onClick() {
        super.onClick();
        SharingActivity.setEnabled(this, !enabled());
        onStartListening();
    }

    private boolean enabled() {
        return getSharedPreferences(SharingService.PREFS, Context.MODE_PRIVATE)
            .getBoolean(SharingService.ENABLED, false);
    }
}
