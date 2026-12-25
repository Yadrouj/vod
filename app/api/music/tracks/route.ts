import { findMusicTrack, loadMusicIndex } from "@/lib/music";
import { publicCacheHeaders } from "@/lib/runtime-cache";

export async function GET(request: Request) {
  const rawIds = new URL(request.url).searchParams.get("ids") ?? "";
  const ids = [...new Set(rawIds.split(",").map((value) => value.trim()).filter(Boolean))].slice(0, 80);
  const index = await loadMusicIndex();
  return Response.json({ tracks: ids.map((id) => findMusicTrack(index, id)).filter(Boolean) }, { headers: publicCacheHeaders({ browserSeconds: 30, edgeSeconds: 120 }) });
}
