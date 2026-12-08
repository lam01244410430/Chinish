package app.chinish;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class OfflineAppTest {
    @Test
    public void recognizesOnlyNonEmptyAuthSessionCookies() {
        String fingerprint = OfflineApp.sessionFingerprint("authjs.session-token=token");
        assertTrue(!fingerprint.isEmpty());
        assertTrue(!OfflineApp.sessionFingerprint("theme=light; __Secure-authjs.session-token.0=part").isEmpty());
        assertEquals("", OfflineApp.sessionFingerprint("authjs.session-token=; authjs.csrf-token=token"));
        assertEquals("", OfflineApp.sessionFingerprint("other-authjs.session-token=token"));
        assertEquals("", OfflineApp.sessionFingerprint(null));
        assertEquals(fingerprint, OfflineApp.sessionFingerprint("theme=light; authjs.session-token=token"));
        assertNotEquals(fingerprint, OfflineApp.sessionFingerprint("authjs.session-token=other"));
        assertEquals(OfflineApp.sessionFingerprint("__Secure-authjs.session-token.0=a; __Secure-authjs.session-token.1=b"),
            OfflineApp.sessionFingerprint("__Secure-authjs.session-token.1=b; __Secure-authjs.session-token.0=a"));
    }
}
