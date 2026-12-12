# iOS recovery and a smaller music experience

## Changes

- `/apps` now has a real iPhone/iPad web-app card: Safari, Share, Add to Home
  Screen, optional Open as Web App and Add. It never offers an APK/IPA as an iOS
  download or exposes the configured private app hostname.
- Installed web apps remember the last public page, filters and scroll. A fresh
  launch at the root may restore it; explicit deep links, reload, browser Back,
  normal browser visits and Home clicks are not redirected. Administrative,
  download, payment, API and private-room URLs are excluded.
- Music recovery saves a bounded queue of IDs, current position, play/pause intent,
  settings and playback context. Tracks/URLs are resolved afresh from the catalogue.
  Warm return retains the same media element. A deliberate pause, including a
  lock-screen pause, is not restarted. iOS Safari also gets warm audio recovery.
- The floating player defaults to a 64px bar, including restored album queues.
  Expanded/immersive controls require an explicit user action. Audio/video DOM is
  not reparented to make the bar smaller.
- Library includes separate viewed/played music, real artwork and artist names,
  per-entry remove and clear. History is local, capped at 50 entries per list and
  expires after 30 days. A failed play attempt is not recorded as a heard track.
- Music sharing prioritizes file + branded caption through the system share sheet,
  with an explicit preparation step and a second send gesture. The user chooses
  Telegram or another app; no bot/channel messages are sent automatically. Telegram
  URL composers remain link-only and have an explicit fallback. The selected audio
  stays byte-for-byte unchanged. Downloads retain their normal site countdown.
- File preparation is first-party-only, abortable, signature-checked and capped at
  20 MiB. Oversized responses and non-audio error pages are cancelled. Unsupported
  browsers/WebViews offer the download fallback rather than pretending to send a file.
- Android mobile preview 0.9.0 (versionCode 9) separates a share chooser's `onPause`
  from real backgrounding at `onStop`, primes the warm decoder before transfer and
  preserves explicit pause intent. Same package and signing certificate as 0.8;
  TV unchanged. Existing Android users must install the new APK for native fixes.

## Verification and limits

Unit tests cover URL safety, expiry/queue bounds, manual pause, position preservation,
audio signatures/size/cancellation, device-local history and native handoff behavior.
Chrome and desktop WebKit browser tests cover install layout, cold session recovery,
warm return without replacing media, explicit link priority, compact bar height,
file/caption payload integrity and recent viewed/played music. Android compiles with
API 35 and its APK signatures/checksums are verified.

Final local results: production build and TypeScript passed; 34 focused tests,
7 Chrome browser checks and 4 WebKit browser checks passed. On Windows, WebKit's
media subprocess needs access outside the restricted execution sandbox: the same
MP3 failed even in a standalone audio-only page under that sandbox. The final
WebKit run passed with local-fixture access; tests still block third-party requests.

Desktop WebKit is not a physical iPhone test, and Android SDK compilation is not
a lock-screen device test. If iOS terminates a web app, a website cannot keep its
audio process running: it restores saved state on the next launch. Safari may
require a fresh tap to resume sound after a cold launch. Calls, OS media focus,
battery restrictions and target-app acceptance still apply. No silent audio,
Wake Lock workaround, background polling or cache of whole media files is added.

Physical checks: install from Safari; play an album; lock/unlock; minimize/reopen;
open/cancel sharing; select Telegram; deliberately pause while the share sheet is
open; return; verify the page, track, queue and position remain correct. Force-close
then relaunch separately to test recovery rather than continuous background audio.
