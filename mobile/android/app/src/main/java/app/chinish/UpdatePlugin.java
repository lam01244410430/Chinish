package app.chinish;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;

/** The app's only network use: finds a newer release APK and hands it to the Android installer. */
@CapacitorPlugin(name = "ChinishUpdate")
public class UpdatePlugin extends Plugin {
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private JSONObject release;

    @Override
    public void load() {
        worker.execute(() -> apk().delete());
    }

    @Override
    protected void handleOnDestroy() {
        worker.shutdownNow();
    }

    private File apk() {
        return new File(getContext().getCacheDir(), "update/chinish.apk");
    }

    private PackageInfo installed() throws Exception {
        return getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
    }

    private InputStream open(String url) throws IOException {
        HttpsURLConnection connection = (HttpsURLConnection) new URL(url).openConnection();
        connection.setConnectTimeout(10_000);
        connection.setReadTimeout(20_000);
        if (connection.getResponseCode() != 200) throw new IOException("HTTP " + connection.getResponseCode());
        return connection.getInputStream();
    }

    @PluginMethod
    public void check(PluginCall call) {
        worker.execute(() -> {
            try {
                PackageInfo app = installed();
                ByteArrayOutputStream text = new ByteArrayOutputStream();
                try (InputStream in = open(UpdatePolicy.FEED)) {
                    byte[] buffer = new byte[4096];
                    for (int n; (n = in.read(buffer)) > 0; ) {
                        text.write(buffer, 0, n);
                        if (text.size() > 65_536) throw new IOException("Feed too large");
                    }
                }
                JSONObject feed = new JSONObject(new String(text.toByteArray(), StandardCharsets.UTF_8));
                boolean newer = UpdatePolicy.accepts(app.getLongVersionCode(), feed.optLong("versionCode"),
                    feed.optString("url"), feed.optString("sha256"), feed.optLong("size"));
                release = newer ? feed : null;
                JSObject result = new JSObject().put("current", app.versionName);
                if (newer) result.put("value", new JSObject()
                    .put("versionName", feed.optString("versionName"))
                    .put("size", feed.optLong("size")));
                else result.put("value", JSONObject.NULL);
                call.resolve(result);
            } catch (Exception exception) {
                call.reject("Update check failed", exception);
            }
        });
    }

    @PluginMethod
    public void install(PluginCall call) {
        worker.execute(() -> {
            JSONObject feed = release;
            File file = apk();
            try {
                if (feed == null) throw new IOException("No update");
                file.getParentFile().mkdirs();
                long size = feed.getLong("size");
                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                long total = 0;
                try (InputStream in = open(feed.getString("url")); OutputStream out = new FileOutputStream(file)) {
                    byte[] buffer = new byte[65_536];
                    for (int n; (n = in.read(buffer)) > 0; ) {
                        if ((total += n) > size) throw new IOException("Larger than announced");
                        digest.update(buffer, 0, n);
                        out.write(buffer, 0, n);
                    }
                }
                StringBuilder hex = new StringBuilder();
                for (byte b : digest.digest()) hex.append(String.format("%02x", b));
                if (total != size || !hex.toString().equals(feed.getString("sha256"))) throw new IOException("Checksum mismatch");
                // Android itself refuses an update signed with another key.
                PackageInfo next = getContext().getPackageManager().getPackageArchiveInfo(file.getPath(), 0);
                if (next == null || !getContext().getPackageName().equals(next.packageName)
                    || next.getLongVersionCode() <= installed().getLongVersionCode()) throw new IOException("Not an update");
                Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
                Intent intent = new Intent(Intent.ACTION_VIEW)
                    .setDataAndType(uri, "application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                // Only the system installer may receive the APK, never another app that opens APK files.
                ResolveInfo installer = getContext().getPackageManager().resolveActivity(intent, PackageManager.MATCH_SYSTEM_ONLY);
                if (installer == null) throw new IOException("No system installer");
                getContext().startActivity(intent.setClassName(installer.activityInfo.packageName, installer.activityInfo.name));
                call.resolve();
            } catch (Exception exception) {
                file.delete();
                call.reject("Update failed", exception);
            }
        });
    }
}
