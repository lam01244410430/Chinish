package app.chinish;

import static app.chinish.NavigationPolicy.Destination.*;
import static org.junit.Assert.assertEquals;

import org.junit.Test;

public class NavigationPolicyTest {
    private final NavigationPolicy policy = new NavigationPolicy("https://chinish.vercel.app");

    @Test
    public void keepsOnlyTheProductionOriginInApp() {
        assertEquals(SITE, policy.destination("https://chinish.vercel.app/dictionary?q=hello"));
        assertEquals(SITE, policy.destination("https://CHINISH.vercel.app:443/login"));
        assertEquals(EXTERNAL, policy.destination("https://www.chinesetest.cn/"));
        assertEquals(EXTERNAL, policy.destination("https://chinish.vercel.app.example.org/"));
        assertEquals(EXTERNAL, policy.destination("https://chinish.vercel.app:444/"));
        assertEquals(EXTERNAL, policy.destination("http://chinish.vercel.app/"));
    }

    @Test
    public void blocksNonWebUrlsAndCredentialsInUrls() {
        assertEquals(BLOCK, policy.destination("file:///android_asset/public/index.html"));
        assertEquals(BLOCK, policy.destination("javascript:void(0)"));
        assertEquals(BLOCK, policy.destination("chinish-retry://reload"));
        assertEquals(BLOCK, policy.destination("https://chinish.vercel.app@example.org/"));
        assertEquals(BLOCK, policy.destination("not a URL"));
    }
}
