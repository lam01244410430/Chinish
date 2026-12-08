package app.chinish;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.util.Log;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/** The only data bridge of the local app: typed dictionary reads and guest review cards. */
@CapacitorPlugin(name = "ChinishDictionary")
public class DictionaryPlugin extends Plugin {
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private Dictionary dictionary;
    private StudyStore study;

    @Override
    public void load() {
        dictionary = new Dictionary(getContext());
        study = new StudyStore(getContext());
    }

    private void run(PluginCall call, Callable<Object> task) {
        worker.execute(() -> {
            try {
                long start = System.nanoTime();
                Object value = task.call();
                Log.d("ChinishData", call.getMethodName() + " " + (System.nanoTime() - start) / 1_000_000 + " ms");
                call.resolve(new JSObject().put("value", value == null ? JSONObject.NULL : value));
            } catch (Exception exception) {
                call.reject("Chinish data unavailable", exception);
            }
        });
    }

    @PluginMethod
    public void search(PluginCall call) {
        run(call, () -> dictionary.search(call.getString("query", ""), call.getInt("offset", 0)));
    }

    @PluginMethod
    public void level(PluginCall call) {
        run(call, () -> dictionary.level(call.getString("level", ""), call.getInt("offset", 0), call.getBoolean("defined", false)));
    }

    @PluginMethod
    public void practice(PluginCall call) {
        run(call, () -> dictionary.practice(call.getString("level", "")));
    }

    @PluginMethod
    public void detail(PluginCall call) {
        run(call, () -> dictionary.detail(call.getString("id", "")));
    }

    @PluginMethod
    public void segment(PluginCall call) {
        run(call, () -> dictionary.segment(call.getString("text", "")));
    }

    @PluginMethod
    public void pack(PluginCall call) {
        run(call, () -> {
            try (InputStream in = getContext().getAssets().open("public/generated/manifest.json");
                 ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[4096];
                int count;
                while ((count = in.read(buffer)) != -1) out.write(buffer, 0, count);
                return new JSONObject(out.toString("UTF-8"));
            }
        });
    }

    @PluginMethod
    public void cards(PluginCall call) {
        run(call, study::cards);
    }

    @PluginMethod
    public void putCard(PluginCall call) {
        String word = call.getString("word", "");
        JSObject data = call.getObject("data");
        if (word.isEmpty() || data == null) {
            call.reject("Invalid card");
            return;
        }
        run(call, () -> {
            study.put(word, data.toString());
            return null;
        });
    }

    @PluginMethod
    public void removeCard(PluginCall call) {
        run(call, () -> {
            study.remove(call.getString("word", ""));
            return null;
        });
    }

    private String text(PluginCall call) {
        String text = call.getString("text", "");
        if (text.isEmpty() || text.length() > 2000) {
            call.reject("Invalid text");
            return null;
        }
        return text;
    }

    @PluginMethod
    public void copy(PluginCall call) {
        String text = text(call);
        if (text == null) return;
        getContext().getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText(null, text));
        call.resolve(new JSObject().put("value", JSONObject.NULL));
    }

    @PluginMethod
    public void share(PluginCall call) {
        String text = text(call);
        if (text == null) return;
        Intent send = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text);
        getActivity().startActivity(Intent.createChooser(send, null));
        call.resolve(new JSObject().put("value", JSONObject.NULL));
    }

    @Override
    protected void handleOnDestroy() {
        worker.execute(() -> {
            dictionary.close();
            study.close();
        });
        worker.shutdown();
    }
}
