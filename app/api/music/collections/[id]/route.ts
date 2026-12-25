import { albumTracks } from "@/lib/album-library";
import { publicCacheHeaders } from "@/lib/runtime-cache";
import { winterCollections, winterTracks } from "@/lib/winter-music";

const tracksById = new Map(winterTracks.map(track => [track.id, track]));

// The shelf only requests queue metadata on Play. Resolve the curated snapshot
// locally, so neither a hit nor an unknown ID can cause a full catalogue load.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const playlist = winterCollections.find(item => item.id === id);
  if (!playlist) return Response.json({ error: "Unknown collection" }, { status: 404 });

  const selected = [...new Set(playlist.trackIds)].flatMap(trackId => {
    const track = tracksById.get(trackId);
    return track ? [track] : [];
  });
  const tracks = albumTracks(selected, playlist.id === "music-video-premieres" ? "video" : "audio");
  return Response.json({ tracks }, {
    headers: publicCacheHeaders({ browserSeconds: 120, edgeSeconds: 300, staleSeconds: 600 }),
  });
}
