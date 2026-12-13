export { default as bundledAppReleases } from "./data/android-app-releases.json";
import { APP_WEB_ORIGIN, SITE_ORIGIN } from './app-origin';

/** Optional operator override; bundled previews are real, debug-signed APKs. */
export function appReleaseUrl(value: string | undefined | null): string | null {
  if (!value?.trim()) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || url.username || url.password || url.hash) return null;
    return url.href;
  } catch { return null; }
}

/** Public download buttons must not disclose the alternate app entry address. */
export function publicAppReleaseUrl(value: string | undefined | null): string | null {
  const valid = appReleaseUrl(value);
  if (!valid) return null;
  const url = new URL(valid);
  if (url.origin === APP_WEB_ORIGIN) return SITE_ORIGIN + url.pathname + url.search;
  return valid;
}

/** Bundled APKs exist on both hosts. External release storage stays absolute. */
export function appDownloadHref(url: string) {
  const release = new URL(url);
  return release.origin === SITE_ORIGIN && release.pathname.startsWith('/apps/releases/')
    ? release.pathname + release.search : url;
}
