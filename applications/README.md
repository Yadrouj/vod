# سرونما applications

The 2027-01-01 previews are **mobile 0.10.0 (10)** and **TV 0.7.0 (7)**. Both use the current site mark, show connection and rendering phases, and offer a retry after eight seconds by touch or remote. Mobile preserves the playback clock on screen lock and stops at the end of a shuffled queue with repeat off. The APKs in `public/apps/releases` are debug-signed previews. Their certificates match the previous previews.

| Edition | Visible name | Application ID | Opens |
| --- | --- | --- | --- |
| Android phone/tablet | سرونما | `ir.sarvnema.app` | configured app origin, `/` |
| Android TV | سرونما | `ir.sarvnema.tv` | configured app origin, `/tv` |

Version 0.6 uses the exact HTTPS app origin above, including relative background
audio URLs. Old same-site navigation is rewritten to the new origin before loading;
the old domain is not granted native privileges. Other `zambeel.ir` subdomains are
not trusted. This changes the entry address; it does not hide third-party media
servers or anonymize traffic. Existing installed PWAs must be reinstalled from the
new origin; a browser cannot migrate their storage/install identity across origins.

DNS alone is not sufficient. The origin is HTTP `109.122.247.136:80`; visitor HTTPS
stays enabled at ArvanCloud. On 2026-12-01, following an explicit owner request, the
existing SarvNema `server_name` directive in the shared edge's
`/opt/arvan-edge/conf.d/old-sites.conf` was extended with the exact
app alias. The existing aliases and upstream were preserved.
The `arvan-edge` nginx syntax check passed before a graceful reload; no containers
were restarted and all other configuration files were unchanged. Backups are under
`/home/ubuntu/vod/.deploy-backups/nginx-alias-20261201T104823Z/`.
Shared proxy changes require separate explicit permission, not a routine deploy.

Public HTTPS pages, bilingual search, `/manifest.webmanifest`, both APK checksums
and the app-origin Socket.IO handshake passed before version 0.6 became the default
download. Never bypass SSL errors in apps. Native integrations still need physical
phone/TV testing; server and browser checks are not a substitute for that.

The alternate app entry address is intentionally not advertised in public pages,
download URLs, or public installation instructions. APK downloads use the main
website. Its exact host receives `noindex, nofollow, noarchive` and `no-referrer`;
its robots response disallows crawling and its sitemap routes do not expose a
catalog. These are discovery/referrer controls, **not authentication or anonymity**:
an installed app can be inspected, and DNS/TLS records are public. Genuine private
access would require a separately designed login/invitation policy.

Both use the exact shared cypress/play mark from `public/brand/sarvnema-mark.svg`,
with an adaptive launcher icon and the same Persian app-name resource. IDs stay
distinct for side-by-side installation and preserve the previous TV package ID.

The existing `/apps` page now introduces both editions, their real capabilities,
setup steps, IDs and separate release links. It remains a page in the existing
Next.js site; no alternate hosted site or duplicate content catalog is created.

## Build

```powershell
./applications/android-mobile/build-debug.ps1
./applications/android-tv/build-debug.ps1
```

See [mobile documentation](android-mobile/README.md) and [TV documentation](android-tv/README.md).
Shared resources live in `android-common/res`; the common SDK CLI pipeline lives in
`tools/build-android-debug.ps1`. No Gradle/plugin download is needed for the preview.

## Release configuration

Add `ANDROID_MOBILE_APK_URL` and `ANDROID_TV_APK_URL` to the site's private environment
only after signed artifacts have actually been hosted. See `release.env.example`.
Never commit signing keys, signing passwords or pretend a debug APK is store-ready.
No production website deployment/store publication is implicit in building the APKs.

## Verify

```powershell
node --import tsx --test scripts/tests/android-apps.test.ts
npx tsc --noEmit
```

Native URI policy tests run on a JDK, with hostile-host/scheme/credential cases.
The test also checks exact brand geometry, labels, separate packages and release
URL validation. Physical-device checks remain necessary for native integrations.
