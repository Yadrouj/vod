import type { IncomingMessage, ServerResponse } from 'node:http';
import { APP_WEB_ORIGIN } from './app-origin';

const primaryHost = /^(?:www\.)?sarvnema\.ir\.?(?::(?:80|443))?$/i;
const pageRoots = new Set([
  'watch', 'watch-together', 'music', 's', 'mag', 'people', 'person', 'tv', 'kids',
]);
const nonPages = new Set([
  'admin', 'api', 'mcp', 'healthz', 'readyz', 'media', 'data', 'socket.io',
  'app-icon', 'sitemap', 'fonts', 'brand', '_next', 'download',
]);

/** Reversible at process startup; never use a client-supplied redirect origin. */
export function temporaryAccessEnabled(value = process.env.SARVNEMA_TEMPORARY_REDIRECT) {
  return !/^(?:0|off|false)$/i.test(value?.trim() ?? '');
}

// Keep machine endpoints and the SEO origin stable. Only change visitor links.
export function visitorOrigin(origin: string, enabled = temporaryAccessEnabled()) {
  return enabled && /^https?:\/\/(?:www\.)?sarvnema\.ir\/?$/i.test(origin) ? APP_WEB_ORIGIN : origin;
}

function isPage(path: string) {
  if (path === '/' || path === '/download/continue' || path === '/download/continue/') return true;
  const parts = path.slice(1).replace(/\/$/, '').split('/');
  const root = parts[0];
  if (!root || nonPages.has(root) || root.startsWith('_')) return false;
  // Single-level pages include the entire /[id] catalogue. Never redirect files,
  // discovery routes, or unknown subtrees such as /apps/releases/.
  if (parts.length === 1) return /^[\w%-]+$/.test(root);
  return pageRoots.has(root) && !/\.[a-z0-9]{1,12}$/i.test(path);
}

export function redirectPublicPage(
  request: Pick<IncomingMessage, 'headers' | 'url' | 'method'>,
  response: Pick<ServerResponse, 'writeHead' | 'end'>,
  enabled = temporaryAccessEnabled(),
): boolean {
  const { headers, url, method } = request;
  if (!enabled || !primaryHost.test(headers.host ?? '') || (method !== 'GET' && method !== 'HEAD')) return false;
  if (headers.rsc || headers['next-router-prefetch'] || headers.upgrade || headers.range) return false;
  // Use the raw origin-form target so repeated/escaped query fields (signed media,
  // Farsi search, invitation tokens) survive byte-for-byte. Never resolve //host.
  if (!url?.startsWith('/') || url.startsWith('//') || /[^\x21-\x7e]|[\\#]/.test(url)) return false;
  const path = url.split('?', 1)[0];
  if (!isPage(path) || /(?:^|\/)(?:\.|%2e){1,2}(?:\/|$)|%2f|%5c/i.test(path)) return false;
  response.writeHead(307, {
    Location: APP_WEB_ORIGIN + url,
    'Cache-Control': 'private, no-store, max-age=0',
    'Referrer-Policy': 'no-referrer',
    'Content-Length': '0',
  });
  response.end();
  return true;
}
