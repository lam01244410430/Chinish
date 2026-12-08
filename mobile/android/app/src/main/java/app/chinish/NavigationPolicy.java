package app.chinish;

import java.net.URI;
import java.net.URISyntaxException;

final class NavigationPolicy {
    enum Destination { SITE, EXTERNAL, BLOCK }

    private final URI site;

    NavigationPolicy(String siteUrl) {
        site = URI.create(siteUrl);
    }

    boolean isSignOut(String url, String method) {
        if (!"POST".equalsIgnoreCase(method)) return false;
        try {
            URI target = new URI(url);
            String path = target.getPath();
            return target.getRawUserInfo() == null && target.getHost() != null
                && site.getScheme().equalsIgnoreCase(target.getScheme())
                && site.getHost().equalsIgnoreCase(target.getHost()) && port(site) == port(target)
                && ("/api/auth/signout".equals(path) || "/api/auth/signout/".equals(path));
        } catch (URISyntaxException e) {
            return false;
        }
    }

    private static int port(URI uri) {
        return uri.getPort() != -1 ? uri.getPort() : "https".equalsIgnoreCase(uri.getScheme()) ? 443 : 80;
    }

    Destination destination(String url) {
        URI target;
        try {
            target = new URI(url);
        } catch (URISyntaxException e) {
            return Destination.BLOCK;
        }
        if (target.getHost() == null || target.getRawUserInfo() != null) return Destination.BLOCK;
        if ("https".equalsIgnoreCase(target.getScheme())) {
            int port = target.getPort() == -1 ? 443 : target.getPort();
            int sitePort = site.getPort() == -1 ? 443 : site.getPort();
            return site.getHost().equalsIgnoreCase(target.getHost()) && port == sitePort
                ? Destination.SITE : Destination.EXTERNAL;
        }
        return "http".equalsIgnoreCase(target.getScheme()) ? Destination.EXTERNAL : Destination.BLOCK;
    }
}
