/** Explicit searches only; this history never leaves the user's device. */
export const SEARCH_HISTORY_KEY = 'sarvnema:search-history:v1';
export const SEARCH_HISTORY_LIMIT = 12;
export function historyQuery(value: string): string {
  return value.normalize('NFKC').replace(/[\u0000-\u001f\u007f]/g, '').replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\s+/g, ' ').trim().slice(0, 120);
}
export function readSearchHistory(raw: string | null): string[] {
  try {
    const rows: unknown = JSON.parse(raw || '[]');
    if (!Array.isArray(rows)) return [];
    const seen = new Set<string>();
    return rows.flatMap(value => {
      if (typeof value !== 'string') return [];
      const q = historyQuery(value), key = q.toLocaleLowerCase();
      if (q.length < 2 || seen.has(key)) return [];
      seen.add(key); return [q];
    }).slice(0, SEARCH_HISTORY_LIMIT);
  } catch { return []; }
}
export function addSearchHistory(rows: readonly string[], value: string): string[] {
  const q = historyQuery(value);
  if (q.length < 2) return [...rows];
  return readSearchHistory(JSON.stringify([q, ...rows]));
}
