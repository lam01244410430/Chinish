package app.chinish;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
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
    private String offlineUtterance;
    private OfflineSpeechCallback offlineCallback;
    private AudioFocusRequest focus;

    private AudioManager audio() {
        return (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
    }

    enum OfflineSpeechResult { SUCCESS, UNAVAILABLE, CANCELLED }

    interface OfflineSpeechCallback {
        void complete(OfflineSpeechResult result);
    }

    @Override
    public void load() {
        focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
            .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_ACCESSIBILITY)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
            .build();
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
                    @Override public void onStop(String id, boolean interrupted) { complete(id, "stopped"); }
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
        cancelOfflinePlayback();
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

    /** Speaks with an installed Mandarin voice only, so it behaves the same with or without a network. */
    @PluginMethod
    public void speakLocal(PluginCall call) {
        speakOffline(call.getString("text", ""), result ->
            call.resolve(new JSObject().put("status", result.name().toLowerCase(Locale.ROOT))));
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
            cancelOfflinePlayback();
            int request = offlineRequest;
            whenInitialized(() -> {
                if (request != offlineRequest) {
                    callback.complete(OfflineSpeechResult.CANCELLED);
                    return;
                }
                if (!ready || text.isEmpty() || text.length() > TextToSpeech.getMaxSpeechInputLength()) {
                    callback.complete(OfflineSpeechResult.UNAVAILABLE);
                    return;
                }
                Set<Voice> voices = engine.getVoices();
                if (voices != null) for (Voice voice : voices) {
                    if (!canSpeakOffline(voice.getLocale(), voice.isNetworkConnectionRequired(), voice.getFeatures())) continue;
                    if (engine.setVoice(voice) != TextToSpeech.SUCCESS) continue;
                    finish("ended");
                    engine.setSpeechRate(1.0f);
                    String utterance = "offline:" + request;
                    if (engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, utterance) == TextToSpeech.SUCCESS) {
                        audio().requestAudioFocus(focus);
                        offlineUtterance = utterance;
                        offlineCallback = callback;
                        return;
                    }
                }
                callback.complete(OfflineSpeechResult.UNAVAILABLE);
            });
        });
    }

    static boolean canSpeakOffline(Locale locale, boolean networkRequired, Set<String> features) {
        return MANDARIN.equals(locale) && !networkRequired
            && (features == null || !features.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED));
    }

    private void cancelOfflinePlayback() {
        offlineRequest++;
        finishOffline(OfflineSpeechResult.CANCELLED);
    }

    private void finishOffline(OfflineSpeechResult result) {
        OfflineSpeechCallback callback = offlineCallback;
        offlineUtterance = null;
        offlineCallback = null;
        if (callback != null) {
            audio().abandonAudioFocusRequest(focus);
            callback.complete(result);
        }
    }

    private void stopPlayback() {
        cancelOfflinePlayback();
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
            if (isPlaying(id)) finish("stopped".equals(status) ? "ended" : status);
            else if (id.equals(offlineUtterance)) {
                if ("ended".equals(status)) finishOffline(OfflineSpeechResult.SUCCESS);
                else if ("stopped".equals(status)) finishOffline(OfflineSpeechResult.CANCELLED);
                else finishOffline(OfflineSpeechResult.UNAVAILABLE);
            }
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
            cancelOfflinePlayback();
            finish("ended");
            if (engine != null) engine.shutdown();
        });
    }
}
