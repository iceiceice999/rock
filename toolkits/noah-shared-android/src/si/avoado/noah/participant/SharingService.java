package si.avoado.noah.participant;

import android.app.*;
import android.content.*;
import android.net.*;
import android.net.wifi.WifiManager;
import android.os.*;
import android.webkit.*;
import org.json.JSONObject;

public final class SharingService extends Service {
    static final String PREFS = "noah-sharing";
    static final String ENABLED = "sharing.enabled";
    static final String STATUS = "sharing.status";
    static final String PASSED = "sharing.passed";
    static final String EARNED = "sharing.earned";
    static final String STOP = "si.avoado.noah.participant.STOP";
    static final String EMBED = "/noah/shared-compute/embed?app=android&v=0.4.0";
    private static final String CHANNEL = "noah-compute";
    private static final int ALERT = 172;
    private final Handler main = new Handler(Looper.getMainLooper());
    private SharedPreferences prefs;
    private PowerManager power;
    private PowerManager.WakeLock awake;
    private WifiManager.WifiLock wifi;
    private WebView worker;
    private long screenOff = -1, startedAt, coolUntil;
    private boolean running, receiverRegistered, ready, busy;
    private int workers;
    private final Runnable tick = this::check;
    private final BroadcastReceiver screen = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            if (Intent.ACTION_SCREEN_OFF.equals(intent.getAction())) {
                screenOff = SystemClock.elapsedRealtime();
                holdCpu(SharingRules.IDLE_MS + 15_000);
                status("画面消灯。3分後に共有を開始します。");
            } else {
                screenOff = -1;
                stopWork();
                status("待機中。画面を消すと3分後に開始します。");
            }
            check();
        }
    };

    @Override public void onCreate() {
        super.onCreate();
        prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        power = getSystemService(PowerManager.class);
        awake = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Noah:Compute");
        awake.setReferenceCounted(false);
        WifiManager manager = getApplicationContext().getSystemService(WifiManager.class);
        if (manager != null) {
            wifi = manager.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "Noah:Compute");
            wifi.setReferenceCounted(false);
        }
        NotificationManager notifications = getSystemService(NotificationManager.class);
        notifications.createNotificationChannel(new NotificationChannel(CHANNEL, "計算共有", NotificationManager.IMPORTANCE_LOW));
        IntentFilter filter = new IntentFilter(Intent.ACTION_SCREEN_OFF);
        filter.addAction(Intent.ACTION_SCREEN_ON);
        filter.addAction(Intent.ACTION_USER_PRESENT);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(screen, filter, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(screen, filter);
        receiverRegistered = true;
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && STOP.equals(intent.getAction())) {
            prefs.edit().putBoolean(ENABLED, false).putString(STATUS, "オフ").apply();
            stopWork();
            main.postDelayed(this::stopSelf, 1500);
            return START_NOT_STICKY;
        }
        if (!prefs.getBoolean(ENABLED, false)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        startForeground(ALERT, notification("待機中。画面を消すと3分後に開始します。"));
        if (!power.isInteractive() && screenOff < 0) {
            screenOff = SystemClock.elapsedRealtime();
            holdCpu(SharingRules.IDLE_MS + 15_000);
        }
        if (worker == null) openWorker();
        check();
        return START_NOT_STICKY;
    }

    private Notification notification(String message) {
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, SharingActivity.class), PendingIntent.FLAG_IMMUTABLE);
        Intent stop = new Intent(this, SharingService.class).setAction(STOP);
        PendingIntent disable = PendingIntent.getService(this, 1, stop, PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(this, CHANNEL).setSmallIcon(android.R.drawable.ic_menu_share)
            .setContentTitle("Nöah 計算共有").setContentText(message).setContentIntent(open)
            .setOngoing(true).setOnlyAlertOnce(true).setVisibility(Notification.VISIBILITY_PUBLIC)
            .addAction(new Notification.Action.Builder(null, "オフにする", disable).build()).build();
    }

    private void status(String text) {
        prefs.edit().putString(STATUS, text).apply();
        getSystemService(NotificationManager.class).notify(ALERT, notification(text));
    }

    static boolean allowedOrigin(android.net.Uri url) {
        android.net.Uri root = android.net.Uri.parse(SharingBuild.ORIGIN);
        return root.getScheme().equals(url.getScheme()) && root.getHost().equals(url.getHost()) &&
                root.getPort() == url.getPort() && url.getUserInfo() == null;
    }

    private void openWorker() {
        worker = new WebView(this);
        worker.getSettings().setJavaScriptEnabled(true);
        worker.getSettings().setDomStorageEnabled(true);
        worker.getSettings().setAllowFileAccess(false);
        worker.getSettings().setAllowContentAccess(false);
        worker.addJavascriptInterface(new StateBridge(), "NoahPoolAndroid");
        worker.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !allowedOrigin(request.getUrl()) ||
                    !"/noah/shared-compute/embed".equals(request.getUrl().getPath());
            }
            @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                ready = false;
                running = false;
                releaseLocks();
                view.destroy();
                worker = null;
                status("計算画面が停止しました。アプリから開き直してください。");
                return true;
            }
        });
        worker.loadUrl(SharingBuild.ORIGIN + EMBED);
    }

    public final class StateBridge {
        @JavascriptInterface public void postMessage(String value) {
            if (value != null && value.length() <= 4096) main.post(() -> onState(value));
        }
    }

    private void onState(String value) {
        try {
            JSONObject state = new JSONObject(value);
            if (state.optInt("v") != 1) return;
            String phase = state.optString("phase");
            if ("idle".equals(phase) || "sharing".equals(phase)) ready = true;
            if ("closed".equals(phase) || "rest".equals(phase) || "signedOut".equals(phase) ||
                    "error".equals(phase) || "updateRequired".equals(phase)) {
                ready = false;
                running = false;
                releaseLocks();
                status(state.optString("message", "計算共有を開始できません。"));
            }
            if ("sharing".equals(phase) || "idle".equals(phase)) {
                prefs.edit().putInt(PASSED, Math.max(0, state.optInt("passedTotal")))
                    .putInt(EARNED, Math.max(0, state.optInt("earnedThisMonth"))).apply();
            }
            if ("sharing".equals(phase) && running) {
                int activeLots = state.optInt("activeLots", -1);
                busy = activeLots != 0;
                if (busy) holdCpu(35_000);
                else releaseLocks();
                if (activeLots > 0 && wifi != null && !wifi.isHeld()) wifi.acquire();
                status((activeLots == 0 ? "仕事を探しています" : "共有中") +
                    " · 合格 " + state.optInt("passedTotal") + " 件");
            }
            if ("idle".equals(phase) && running) {
                running = false;
                releaseLocks();
            }
        } catch (Exception ignored) { /* Ignore unrecognized bridge messages. */ }
    }

    private void check() {
        main.removeCallbacks(tick);
        if (!prefs.getBoolean(ENABLED, false)) return;
        if (screenOff < 0) return;
        if (power.isInteractive()) {
            main.postDelayed(tick, 300);
            return;
        }
        long now = SystemClock.elapsedRealtime();
        long remaining = SharingRules.IDLE_MS - (now - screenOff);
        if (remaining > 0) {
            main.postDelayed(tick, remaining);
            return;
        }
        boolean hot = power.getCurrentThermalStatus() >= PowerManager.THERMAL_STATUS_SEVERE;
        if (hot) coolUntil = now + SharingRules.COOL_DOWN_MS;
        Intent battery = registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
        boolean plugged = battery != null && battery.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) != 0;
        int level = battery == null ? -1 : battery.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
        int scale = battery == null ? 0 : battery.getIntExtra(BatteryManager.EXTRA_SCALE, 0);
        int percent = scale <= 0 ? -1 : 100 * level / scale;
        ConnectivityManager network = getSystemService(ConnectivityManager.class);
        NetworkCapabilities caps = network.getNetworkCapabilities(network.getActiveNetwork());
        boolean unmetered = caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) &&
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED);
        boolean permitted = SharingRules.permits(plugged, percent, running, power.isPowerSaveMode(), now < coolUntil, unmetered);
        if (running && (!permitted || (!plugged && batteryExpired(now))
                || SharingRules.workers(plugged) != workers)) {
            stopWork();
            status("端末条件が変わったため停止しました。");
        } else if (!running && ready && permitted && worker != null &&
                (plugged || !batteryExpired(now))) {
            workers = SharingRules.workers(plugged);
            if (startedAt == 0) startedAt = now;
            running = true;
            busy = true;
            kick("start({kind:'android',workers:" + workers + "})");
            status("仕事を探しています。");
        } else if (!permitted) {
            releaseLocks();
            status("電池・省電力・温度・回線の条件を待っています。");
        } else if (!ready) {
            releaseLocks();
        }
        if (running && busy) holdCpu(35_000);
        main.postDelayed(tick, 5000);
    }

    private boolean batteryExpired(long now) {
        return SharingRules.BATTERY_SESSION_MS > 0 && startedAt != 0 &&
            now - startedAt >= SharingRules.BATTERY_SESSION_MS;
    }

    private void kick(String call) {
        if (worker != null) worker.evaluateJavascript("window.noahPoolEmbed&&window.noahPoolEmbed." + call, null);
    }

    private void holdCpu(long duration) {
        awake.acquire(duration);
    }

    private void releaseLocks() {
        if (awake != null && awake.isHeld()) awake.release();
        if (wifi != null && wifi.isHeld()) wifi.release();
        busy = false;
    }

    private void stopWork() {
        main.removeCallbacks(tick);
        if (running) kick("stop()");
        running = false;
        if (screenOff < 0) startedAt = 0;
        releaseLocks();
    }

    @Override public void onDestroy() {
        stopWork();
        if (receiverRegistered) unregisterReceiver(screen);
        if (worker != null) {
            worker.removeJavascriptInterface("NoahPoolAndroid");
            worker.destroy();
        }
        stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }
}
