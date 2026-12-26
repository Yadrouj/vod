import { archiveCard, ARCHIVE_BATCH_SIZE, ARCHIVE_PAGE_SIZE } from "@/lib/archive-cards";
import { browseVodIndex, loadOldIranianVodIndex, loadVodIndex } from "@/lib/vod-index";
import { loadSearchRankingSignals } from "@/lib/search-popularity";
import { homeCollection } from "@/lib/home-shelves";
import { getLocale } from "@/lib/server-locale";

export async function GET(request: Request) {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const rawOffset = Number(params.offset || 0);
  if (!Number.isInteger(rawOffset) || rawOffset < 0 || rawOffset >= ARCHIVE_PAGE_SIZE) {
    return Response.json({ error: "Invalid offset" }, { status: 400 });
  }
  const index = params.section === "old-iranian-films" ? await loadOldIranianVodIndex() : await loadVodIndex();
  const collection = params.collection ? await homeCollection(params.collection, await getLocale()) : null;
  if (params.collection && !collection) return Response.json({ error: "Unknown collection" }, { status: 404 });
  const result = browseVodIndex(index, params, ARCHIVE_PAGE_SIZE, params.q ? await loadSearchRankingSignals() : {}, collection?.items);
  return Response.json({ items: result.items.slice(rawOffset, rawOffset + ARCHIVE_BATCH_SIZE).map(archiveCard), page: result.page }, {
    headers: collection ? { "Cache-Control": "private, max-age=30", "Vary": "Cookie" } : { "Cache-Control": "public, max-age=30, s-maxage=60" },
  });
}
