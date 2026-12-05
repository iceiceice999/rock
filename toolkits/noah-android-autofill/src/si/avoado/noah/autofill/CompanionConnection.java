package si.avoado.noah.autofill;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.net.ssl.HttpsURLConnection;

final class CompanionConnection {
    static final String ORIGIN = "https://avoado.si";
    static final String PROFILE = ORIGIN + "/api/noah/profile?view=";
    private static final String KEY = "noah-companion-device";
    private final SharedPreferences preferences;

    CompanionConnection(Context context) {
        preferences = context.getSharedPreferences(KEY, Context.MODE_PRIVATE);
    }

    boolean connected() {
        return preferences.getLong("expiresAt", 0) > System.currentTimeMillis();
    }

    void disconnect() {
        if (!preferences.edit().clear().commit()) throw new IllegalStateException();
    }

    private SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        KeyStore.Entry entry = store.getEntry(KEY, null);
        if (entry instanceof KeyStore.SecretKeyEntry) return ((KeyStore.SecretKeyEntry) entry).getSecretKey();
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(KEY,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return generator.generateKey();
    }

    void connect(String cookie) throws Exception {
        if (cookie == null || cookie.isEmpty()) throw new IllegalStateException();
        String owner = request("companion-autofill", cookie, null, null).getString("ownerScope");
        JSONObject reply = request("companion-device", cookie, owner, null);
        String token = reply.getString("token");
        long expiresAt = reply.getLong("expiresAt");
        if (!token.startsWith("af1.") || expiresAt <= System.currentTimeMillis()) throw new IllegalStateException();
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, key());
        byte[] iv = cipher.getIV();
        if (iv.length != 12) throw new IllegalStateException();
        byte[] payload = cipher.doFinal(token.getBytes(StandardCharsets.UTF_8));
        byte[] sealed = Arrays.copyOf(iv, iv.length + payload.length);
        System.arraycopy(payload, 0, sealed, iv.length, payload.length);
        if (!preferences.edit().putString("sealed", Base64.encodeToString(sealed, Base64.NO_WRAP))
            .putLong("expiresAt", expiresAt).commit()) throw new IllegalStateException();
    }

    String read(String field) throws Exception {
        if (!connected()) throw new IllegalStateException();
        String stored = preferences.getString("sealed", "");
        byte[] sealed = Base64.decode(stored, Base64.NO_WRAP);
        if (sealed.length < 29) throw new IllegalStateException();
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, sealed, 0, 12));
        String token = new String(cipher.doFinal(sealed, 12, sealed.length - 12), StandardCharsets.UTF_8);
        String value = request("companion-device", null, null, token).getJSONObject("fields").optString(field, "");
        if (!stored.equals(preferences.getString("sealed", "")) || !connected()) throw new IllegalStateException();
        return value;
    }

    private static JSONObject request(String view, String cookie, String owner, String token) throws Exception {
        HttpsURLConnection http = (HttpsURLConnection) new URL(PROFILE + view).openConnection();
        try {
            http.setInstanceFollowRedirects(false);
            http.setConnectTimeout(7000);
            http.setReadTimeout(7000);
            http.setRequestProperty("Cache-Control", "no-store");
            if (cookie != null) http.setRequestProperty("Cookie", cookie);
            if (token != null) http.setRequestProperty("Authorization", "Bearer " + token);
            if (owner != null) {
                http.setRequestMethod("POST");
                http.setRequestProperty("Origin", ORIGIN);
                http.setRequestProperty("X-Rock-Owner-Scope", owner);
            }
            if (http.getResponseCode() != 200) throw new IllegalStateException();
            try (InputStream stream = http.getInputStream(); ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[1024];
                int length;
                while ((length = stream.read(buffer)) != -1) {
                    if (bytes.size() + length > 8192) throw new IllegalStateException();
                    bytes.write(buffer, 0, length);
                }
                return new JSONObject(bytes.toString("UTF-8"));
            }
        } finally {
            http.disconnect();
        }
    }
}
