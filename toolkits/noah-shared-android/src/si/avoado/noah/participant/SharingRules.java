package si.avoado.noah.participant;

final class SharingRules {
    static final long IDLE_MS = SharingRuleValues.IDLE_MS;
    static final long BATTERY_SESSION_MS = SharingRuleValues.BATTERY_SESSION_MS;
    static final long COOL_DOWN_MS = SharingRuleValues.COOL_DOWN_MS;

    private SharingRules() {}

    static int workers(boolean plugged) {
        return plugged ? SharingRuleValues.POWER_WORKERS : SharingRuleValues.BATTERY_WORKERS;
    }

    static boolean permits(boolean plugged, int percent, boolean existing,
            boolean powerSave, boolean hot, boolean unmetered) {
        if (powerSave || hot || !unmetered) return false;
        return plugged || percent >= (existing ? SharingRuleValues.BATTERY_STOP : SharingRuleValues.BATTERY_START);
    }
}
