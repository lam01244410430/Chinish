package app.chinish;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class OfflineAppTest {
    @Test
    public void recognizesOnlyNonEmptyAuthSessionCookies() {
        assertTrue(OfflineApp.hasSessionCookie("authjs.session-token=token"));
        assertTrue(OfflineApp.hasSessionCookie("theme=light; __Secure-authjs.session-token.0=part"));
        assertFalse(OfflineApp.hasSessionCookie("authjs.session-token=; authjs.csrf-token=token"));
        assertFalse(OfflineApp.hasSessionCookie("other-authjs.session-token=token"));
        assertFalse(OfflineApp.hasSessionCookie(null));
    }
}
