# سرونما applications

| Edition | Visible name | Application ID | Opens |
| --- | --- | --- | --- |
| Android phone/tablet | سرونما | `ir.sarvnema.app` | `https://sarvnema.zambeel.ir/` |
| Android TV | سرونما | `ir.sarvnema.tv` | `https://sarvnema.zambeel.ir/tv` |

Version 0.6 uses the exact HTTPS app origin above, including relative background
audio URLs. Old same-site navigation is rewritten to the new origin before loading;
the old domain is not granted native privileges. Other `zambeel.ir` subdomains are
not trusted. This changes the entry address; it does not hide third-party media
servers or anonymize traffic. Existing installed PWAs must be reinstalled from the
new origin; a browser cannot migrate their storage/install identity across origins.

DNS alone is not sufficient. In ArvanCloud, configure the new host's origin as
HTTP `109.122.247.136:80` with origin Host header `sarvnema.ir`, keeping visitor HTTPS
enabled. This reuses the existing SarvNema upstream without modifying shared nginx.
Check `/manifest.webmanifest`, `/api/suggest` and Socket.IO on the new hostname
before promoting the new APKs to default downloads. Never bypass SSL errors in apps.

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
