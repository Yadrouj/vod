import { findMusicTrack, loadMusicIndex } from "@/lib/music";
import { missingLibraryResponse, streamMelodifyFile } from "@/lib/melodify-library";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Props = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Props) {
  const { id: rawId } = await params;
  const id = rawId.replace(/\.mp3$/iu, "");
  if (!/^(?:melodify-\d+|indian-[a-z0-9]+(?:-[a-z0-9]+)*)$/u.test(id) || id.length > 100) return new Response(null, { status: 404 });
  const track = findMusicTrack(await loadMusicIndex(), id);
  const source = track?.sources.find(item => item.provider === "melodify" && item.kind === "stream");
  if (!track || !source) return Response.json({ error: "Music track not found." }, { status: 404 });
  const response = source.available === false ? null : await streamMelodifyFile(request, track, source);
  return response ?? missingLibraryResponse(track);
}
