package app.chinish;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.ArrayDeque;
import java.util.Collections;
import java.util.Locale;
import org.junit.Test;

public class ChinishSpeechPluginTest {
    @Test
    public void offlineSpeechNeedsAnInstalledMandarinVoice() {
        assertTrue(ChinishSpeechPlugin.canSpeakOffline(Locale.SIMPLIFIED_CHINESE, false, Collections.emptySet()));
        assertFalse(ChinishSpeechPlugin.canSpeakOffline(Locale.SIMPLIFIED_CHINESE, true, Collections.emptySet()));
        assertFalse(ChinishSpeechPlugin.canSpeakOffline(Locale.SIMPLIFIED_CHINESE, false, Collections.singleton("notInstalled")));
        assertFalse(ChinishSpeechPlugin.canSpeakOffline(Locale.TRADITIONAL_CHINESE, false, Collections.emptySet()));
    }

    @Test
    public void navigationAndPauseQueueStopsOnThePluginThreadBeforeInitialization() {
        ArrayDeque<Runnable> tasks = new ArrayDeque<>();
        ChinishSpeechPlugin plugin = new ChinishSpeechPlugin() {
            @Override
            public void execute(Runnable runnable) {
                tasks.add(runnable);
            }
        };

        plugin.stopForLifecycle();
        assertEquals(1, tasks.size());
        tasks.remove().run();

        plugin.handleOnPause();
        assertEquals(1, tasks.size());
        tasks.remove().run();
    }
}
