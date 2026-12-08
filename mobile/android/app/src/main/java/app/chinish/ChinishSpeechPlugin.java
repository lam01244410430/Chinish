package app.chinish;

import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.Locale;
import java.util.Set;

@CapacitorPlugin(name = ChinishSpeechPlugin.NAME)
public class ChinishSpeechPlugin extends Plugin {
    static final String NAME = "ChinishSpeech";
    private static final Locale MANDARIN = Locale.SIMPLIFIED_CHINESE;
    private final ArrayList<Runnable> pending = new ArrayList<>();
    private TextToSpeech engine;
    private boolean initialized;
    private boolean ready;
    private PluginCall playing;
    private int offlineRequest;

    interface OfflineSpeechCallback {
        void complete(boolean success);
    }

    @Override
    public void load() {
        engine = new TextToSpeech(getContext(), status -> execute(() -> {
            ready = status == TextToSpeech.SUCCESS;
            if (ready) {
                engine.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override public void onStart(String id) {
                        execute(() -> {
                            if (isPlaying(id)) playing.resolve(new JSObject().put("status", "started"));
                        });
                    }
                    @Override public void onRangeStart(String id, int start, int end, int frame) {
                        execute(() -> {
                            if (isPlaying(id)) {
                                playing.resolve(new JSObject().put("status", "range").put("start", start).put("end", end));
                            }
                        });
                    }
                    @Override public void onDone(String id) { complete(id, "ended"); }
                    @Override public void onError(String id) { complete(id, "error"); }
                    @Override public void onStop(String id, boolean interrupted) { complete(id, "ended"); }
                });
            }
            initialized = true;
            for (Runnable task : pending) task.run();
            pending.clear();
        }));
    }

    @PluginMethod
    public void isAvailable(PluginCall call) {
        whenInitialized(() -> call.resolve(new JSObject().put("available",
            ready && engine.isLanguageAvailable(MANDARIN) >= TextToSpeech.LANG_AVAILABLE)));
    }

    @PluginMethod(returnType = PluginMethod.RETURN_CALLBACK)
    public void speak(PluginCall call) {
        String text = call.getString("text", "");
        double rate = call.getDouble("rate", 1.0);
        if (text.isEmpty() || text.length() > TextToSpeech.getMaxSpeechInputLength() || !(rate > 0 && rate <= 2)) {
            call.resolve(new JSObject().put("status", "error"));
            return;
        }
        finish("ended");
        offlineRequest++;
        call.setKeepAlive(true);
        playing = call;
        whenInitialized(() -> {
            if (playing != call) return;
            if (!ready || engine.setLanguage(MANDARIN) < TextToSpeech.LANG_AVAILABLE
                || engine.setSpeechRate((float) rate) != TextToSpeech.SUCCESS
                || engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, call.getCallbackId()) != TextToSpeech.SUCCESS) {
                if (ready) engine.stop();
                finish("error");
            }
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        if (isPlaying(call.getString("id"))) stopPlayback();
        call.resolve();
    }

    void stopForLifecycle() {
        execute(this::stopPlayback);
    }

    void speakOffline(String text, OfflineSpeechCallback callback) {
        execute(() -> {
            int request = ++offlineRequest;
            whenInitialized(() -> {
                if (request != offlineRequest || !ready || text.isEmpty() || text.length() > TextToSpeech.getMaxSpeechInputLength()) {
                    callback.complete(false);
                    return;
                }
                Set<Voice> voices = engine.getVoices();
                if (voices != null) for (Voice voice : voices) {
                    if (voice.isNetworkConnectionRequired() || !MANDARIN.equals(voice.getLocale())) continue;
                    if (engine.setVoice(voice) != TextToSpeech.SUCCESS) continue;
                    finish("ended");
                    engine.setSpeechRate(1.0f);
                    if (engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, "offline") == TextToSpeech.SUCCESS) {
                        callback.complete(true);
                        return;
                    }
                }
                callback.complete(false);
            });
        });
    }

    private void stopPlayback() {
        offlineRequest++;
        finish("ended");
        if (ready) engine.stop();
    }

    private void whenInitialized(Runnable task) {
        if (initialized) task.run();
        else pending.add(task);
    }

    private boolean isPlaying(String id) {
        return playing != null && playing.getCallbackId().equals(id);
    }

    private void complete(String id, String status) {
        execute(() -> {
            if (isPlaying(id)) finish(status);
        });
    }

    private void finish(String status) {
        if (playing == null) return;
        PluginCall call = playing;
        playing = null;
        call.setKeepAlive(false);
        call.resolve(new JSObject().put("status", status));
    }

    @Override
    protected void handleOnPause() {
        stopForLifecycle();
    }

    @Override
    protected void handleOnDestroy() {
        execute(() -> {
            pending.clear();
            finish("ended");
            if (engine != null) engine.shutdown();
        });
    }
}
