package app.chinish;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class UpdatePolicyTest {
    private static final String URL = UpdatePolicy.ASSETS + "android-v2.3.1/chinish-2.3.1.apk";
    private static final String SHA = "aee14cb9bf3ec958699efdd67b26bd493bb189a1cc1686c0a4b45eb3b0163870";

    @Test
    public void acceptsOnlyANewerVersion() {
        assertTrue(UpdatePolicy.accepts(11, 12, URL, SHA, 34_000_000));
        assertFalse(UpdatePolicy.accepts(12, 12, URL, SHA, 34_000_000));
        assertFalse(UpdatePolicy.accepts(12, 11, URL, SHA, 34_000_000));
        assertFalse(UpdatePolicy.accepts(12, 0, URL, SHA, 34_000_000));
    }

    @Test
    public void rejectsOtherHostsBadChecksumsAndSizes() {
        assertFalse(UpdatePolicy.accepts(11, 12, "https://example.org/chinish.apk", SHA, 34_000_000));
        assertFalse(UpdatePolicy.accepts(11, 12, "http" + URL.substring(5), SHA, 34_000_000));
        assertFalse(UpdatePolicy.accepts(11, 12, UpdatePolicy.ASSETS + "../../../evil/x/releases/download/v/a.apk", SHA, 34_000_000));
        assertFalse(UpdatePolicy.accepts(11, 12, URL + "?x=.apk", SHA, 34_000_000));
        assertFalse(UpdatePolicy.accepts(11, 12, URL, SHA.toUpperCase(), 34_000_000));
        assertFalse(UpdatePolicy.accepts(11, 12, URL, SHA.substring(1), 34_000_000));
        assertFalse(UpdatePolicy.accepts(11, 12, URL, "", 34_000_000));
        assertFalse(UpdatePolicy.accepts(11, 12, URL, SHA, 0));
        assertFalse(UpdatePolicy.accepts(11, 12, URL, SHA, UpdatePolicy.MAX_BYTES + 1));
    }
}
