# December 11: source refresh, sharing, Android audio and search history

- Source review: 20 bounded, isolated provider jobs attempted; successful output
  is recorded in `lib/data/source-review-2026-12-11.json`. Unavailable/time-limited
  providers retain their previous catalog; failure is not a successful refresh.
- Video overlay: 22 updated titles, including 2 genuinely new catalog IDs;
  431 added links and 574 renewed URLs. Existing title archives are preserved.
- Music overlay: 66 verified records (13 new tracks and 53 enrichments), plus
  22 playable Mostafa Javidan tracks from the credited publisher's collection.
  Prefix verification is a reachability/container check, not full-file playback.
- Shares: `/s/video/ID?season=1&episode=2` and `/s/music/ID` open the real player,
  with download navigation and branded, real-artwork 1200×630 social previews.
  Social apps decide whether to show link cards; browsers still control autoplay.
  Restricted titles remain restricted. Signed upstream URLs are not share URLs.
- Search history: at most 12 explicit queries, newest first; Unicode/Persian and
  case normalization, individual remove, repeat and clear-all. Stored only in the
  current browser/app, never synced or uploaded. Keystrokes alone are not recorded.
- Android mobile preview 0.8.0 (versionCode 8): pre-buffer without audio focus,
  reuse the prepared source, align the elapsed clock and wait for actual native
  playback before suspending web audio. Manual pause, queue, transient focus and
  rapid lock/unlock retain their existing behavior. Native failure keeps working
  web audio available. TV is unchanged. Existing installations need the new APK;
  a website deployment cannot replace native code in an already installed APK.

## Verification

Unit/structural/JS handoff tests, JDK policy/startup tests, Android API-35 compilation,
APK v2/v3 signatures and same-signer upgrade checks, TypeScript, production build,
and Chrome mobile/desktop sharing/history regressions are part of this release.
There is no connected physical Android device: uninterrupted lock playback still
needs a real-device test, including Bluetooth/headset and battery-saver conditions.

Install the mobile preview from `https://sarvnema.ir/apps`. Play a track, lock for
30 seconds, unlock, minimize/reopen, manually pause then lock, skip via the lock
screen, and repeat with a headset. Expected: no forced preparation pause, no
restart at an old position, and no revival of a deliberately paused track.

Deployment must preserve the live server catalogs and regenerate its runtime
music suggestion snapshot from those catalogs plus the new overlays, rather than
replacing server-only music records with the laptop's smaller search index.
