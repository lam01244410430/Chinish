package app.chinish;

import static app.chinish.NavigationPolicy.Destination.*;
import static org.junit.Assert.assertEquals;

import org.junit.Test;

public class NavigationPolicyTest {
    private final NavigationPolicy policy = new NavigationPolicy("https://localhost");

    @Test
    public void keepsOnlyTheBundledAppInTheWebView() {
        assertEquals(APP, policy.destination("https://localhost/index.html#dictionary"));
        assertEquals(APP, policy.destination("https://LOCALHOST/"));
        assertEquals(EXTERNAL, policy.destination("https://chinish.vercel.app/learn"));
        assertEquals(EXTERNAL, policy.destination("https://localhost.example.org/"));
        assertEquals(EXTERNAL, policy.destination("https://localhost:444/"));
    }

    @Test
    public void blocksCleartextNonWebUrlsAndCredentialsInUrls() {
        assertEquals(BLOCK, policy.destination("http://localhost/"));
        assertEquals(BLOCK, policy.destination("http://chinish.vercel.app/"));
        assertEquals(BLOCK, policy.destination("file:///android_asset/public/index.html"));
        assertEquals(BLOCK, policy.destination("javascript:void(0)"));
        assertEquals(BLOCK, policy.destination("https://localhost@example.org/"));
        assertEquals(BLOCK, policy.destination("not a URL"));
    }
}
