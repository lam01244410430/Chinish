package app.chinish;

import java.net.URI;
import java.net.URISyntaxException;

/** Only the bundled app may load in the WebView; other HTTPS pages open in the system browser. */
final class NavigationPolicy {
    enum Destination { APP, EXTERNAL, BLOCK }

    private final URI app;

    NavigationPolicy(String appUrl) {
        app = URI.create(appUrl);
    }

    Destination destination(String url) {
        URI target;
        try {
            target = new URI(url);
        } catch (URISyntaxException e) {
            return Destination.BLOCK;
        }
        if (target.getHost() == null || target.getRawUserInfo() != null) return Destination.BLOCK;
        if (app.getScheme().equalsIgnoreCase(target.getScheme()) && app.getHost().equalsIgnoreCase(target.getHost())
                && app.getPort() == target.getPort()) {
            return Destination.APP;
        }
        return "https".equalsIgnoreCase(target.getScheme()) ? Destination.EXTERNAL : Destination.BLOCK;
    }
}
