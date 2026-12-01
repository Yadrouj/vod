import ir.sarvnema.shell.UrlPolicy;

public final class UrlPolicySpec {
    private static void check(boolean value, String label) { if (!value) throw new AssertionError(label); }
    public static void main(String[] args) {
        for (String value : new String[] {"https://sarvnema.zambeel.ir/", "https://sarvnema.zambeel.ir:443/music", "https://SARVNEMA.ZAMBEEL.IR/watch/tt0903747", "https://sarvnema.zambeel.ir/download/continue?url=https%3A%2F%2Fcdn.example%2Fa.mp4"}) check(UrlPolicy.trusted(value), value);
        for (String value : new String[] {null,"", "http://sarvnema.ir/", "https://sarvnema.ir.evil.test/", "https://sarvnema.ir@evil.test/", "https://evil.test@sarvnema.ir/", "https://sarvnema.ir:8443/", "https://sarvnema%2eir/", "https://sarvnema.ir\\@evil.test/", "javascript:alert(1)", "file:///etc/passwd", "content://ir.sarvnema.app/private", "intent://sarvnema.ir", "https://music.sarvnema.ir/"}) check(!UrlPolicy.trusted(value), "rejected " + value);
        check(UrlPolicy.mediaFile("https://cdn.example/movie.MKV?token=public"), "media extension with query");
        check(UrlPolicy.mediaFile("https://music.sarvnema.ir/ABBA/song.mp3"), "music CDN download, not app origin");
        check(!UrlPolicy.mediaFile("https://cdn.example/song.mp3/evil.html"), "extension must end path");
        check(!UrlPolicy.mediaFile("http://cdn.example/movie.mp4"), "no cleartext native download");
        check(UrlPolicy.downloadPage("https://sarvnema.zambeel.ir/download/continue?url=x"), "countdown page");
        check(UrlPolicy.downloadPage("https://sarvnema.zambeel.ir/d/abc123"), "short download URL");
        check(!UrlPolicy.trusted("https://sarvnema.ir/"), "old origin is not privileged");
        check(!UrlPolicy.trusted("https://sarvnema.zambeel.ir.evil.test/"), "no suffix trust");
        check(!UrlPolicy.trusted("https://evil.test@sarvnema.zambeel.ir/"), "no user info");
        check(!UrlPolicy.trusted("https://sarvnema.zambeel.ir:8443/"), "no alternate port");
        check(UrlPolicy.appUrl("https://sarvnema.ir/music?q=a%20b#play").equals("https://sarvnema.zambeel.ir/music?q=a%20b#play"), "migration preserves encoded query/fragment");
        check(UrlPolicy.appUrl("https://sarvnema.ir.evil.test/").equals("https://sarvnema.ir.evil.test/"), "no lookalike migration");
        check(!UrlPolicy.downloadPage("https://cdn.example/download/continue"), "no external countdown trust");
        check(!UrlPolicy.downloadPage("https://sarvnema.ir/music/track"), "regular page cannot auto-download arbitrary redirects");
        System.out.println("PASS: URL policy cases, trusted origin, countdown and media classification");
    }
}
