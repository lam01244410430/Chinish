package app.chinish;

import static org.junit.Assert.assertEquals;

import java.util.ArrayDeque;
import org.junit.Test;

public class ChinishSpeechPluginTest {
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
