package app.chinish;

/** Accepts only a newer APK from this project's GitHub releases with a full SHA-256. */
final class UpdatePolicy {
    static final String FEED = "https://github.com/lam01244410430/Chinish/releases/latest/download/update.json";
    static final String ASSETS = "https://github.com/lam01244410430/Chinish/releases/download/";
    static final long MAX_BYTES = 200L * 1024 * 1024;

    private UpdatePolicy() {}

    static boolean accepts(long installed, long versionCode, String url, String sha256, long size) {
        return versionCode > installed
            && url != null && url.startsWith(ASSETS) && url.endsWith(".apk")
            && url.indexOf('?') < 0 && url.indexOf('#') < 0 && !url.contains("..")
            && sha256 != null && sha256.matches("[0-9a-f]{64}")
            && size > 0 && size <= MAX_BYTES;
    }
}
