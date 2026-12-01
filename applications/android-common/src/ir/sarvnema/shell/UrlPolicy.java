package ir.sarvnema.shell;

import java.net.URI;
import java.util.Locale;

/** Pure Java policy, independently tested without an Android device. */
public final class UrlPolicy {
    public static final String APP_ORIGIN = "https://sarvnema.zambeel.ir";
    private UrlPolicy() {}
    public static boolean https(String value) {
        try {
            URI uri = new URI(value);
            return "https".equalsIgnoreCase(uri.getScheme()) && uri.getHost() != null
                && uri.getRawUserInfo() == null && (uri.getPort() == -1 || uri.getPort() == 443)
                && !value.contains("\\");
        } catch (Exception ignored) { return false; }
    }
    public static boolean trusted(String value) {
        try { return https(value) && "sarvnema.zambeel.ir".equalsIgnoreCase(new URI(value).getHost()); }
        catch (Exception ignored) { return false; }
    }
    /** Migrate only the exact old HTTPS origin, never an arbitrary subdomain. */
    public static String appUrl(String value) {
        try {
            if (https(value) && "sarvnema.ir".equalsIgnoreCase(new URI(value).getHost())) {
                URI uri = new URI(value);
                return APP_ORIGIN + (uri.getRawPath().isEmpty() ? "/" : uri.getRawPath())
                    + (uri.getRawQuery() == null ? "" : "?" + uri.getRawQuery())
                    + (uri.getRawFragment() == null ? "" : "#" + uri.getRawFragment());
            }
        } catch (Exception ignored) {}
        return value;
    }
    public static boolean downloadPage(String value) {
        if (!trusted(value)) return false;
        try {
            String path = new URI(value).getPath();
            return path.startsWith("/download/") || path.startsWith("/d/");
        } catch (Exception ignored) { return false; }
    }
    public static boolean mediaFile(String value) {
        if (!https(value)) return false;
        try { return new URI(value).getPath().toLowerCase(Locale.ROOT).matches(".*\\.(mp3|m4a|aac|flac|wav|ogg|opus|mp4|m4v|webm|mkv|zip|srt|vtt|ass|ssa)$"); }
        catch (Exception ignored) { return false; }
    }
}
