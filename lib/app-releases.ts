export { default as bundledAppReleases } from "./data/android-app-releases.json";
import { APP_WEB_ORIGIN } from './app-origin';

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
  if (url.origin === APP_WEB_ORIGIN) return new URL(url.pathname + url.search, 'https://sarvnema.ir').href;
  return valid;
}
