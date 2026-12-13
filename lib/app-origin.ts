export const APP_WEB_ORIGIN = 'https://sarvnema.zambeel.ir';
const appHostname = new URL(APP_WEB_ORIGIN).hostname;
export const SITE_ORIGIN = 'https://sarvnema.ir';

/** Shares created on the working site should not require the recipient to
 * reach the original host first. Never reflect a preview or arbitrary host. */
export function sharingOrigin(current?: string) {
  return current === APP_WEB_ORIGIN ? APP_WEB_ORIGIN : SITE_ORIGIN;
}
export const APP_HOST_PATTERN = `${appHostname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.?(?::[0-9]+)?`;
export const APP_PRIVATE_HEADERS = [
  { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
  { key: 'Referrer-Policy', value: 'no-referrer' },
];

export function isPrivateAppHost(value: string | undefined | null): boolean {
  if (!value || /[\s@\/?#\\,]/u.test(value)) return false;
  try { return new URL(`https://${value}`).hostname.replace(/\.$/, '').toLowerCase() === appHostname; }
  catch { return false; }
}

/** Discovery exclusion is not authentication; native apps retain normal access. */
export function privateAppDiscoveryResponse(host: string | undefined, pathname: string) {
  if (!isPrivateAppHost(host)) return null;
  // Crawlers must be able to read noindex and the primary canonical on HTML pages.
  if (pathname === '/robots.txt') return { status: 200, body: [
    'User-agent: *', 'Allow: /', 'Disallow: /admin', 'Disallow: /api/',
    'Allow: /api/share-image/', 'Disallow: /watch-together/', 'Disallow: /download/', '',
  ].join('\n') };
  if (/^\/(?:sitemap(?:-\d+|\/\d+)?\.xml|mag\/sitemap(?:\/\d+)?\.xml)$/.test(pathname)) return { status: 404, body: 'Not found\n' };
  return null;
}

/** Preserve explicit operator policies, adding only our exact app alias when
 * the primary SarvNema origin is already trusted. Never allow *.zambeel.ir. */
export function appSocketOrigins(configured: string) {
  const origins=configured.split(',').map(value=>value.trim()).filter(Boolean);
  return origins.includes('https://sarvnema.ir') ? [...new Set([...origins,APP_WEB_ORIGIN])] : origins;
}
