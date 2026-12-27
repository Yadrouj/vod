import { importedMusicFallback, importedMusicTrack } from "@/lib/music";
import { missingLibraryResponse, streamMelodifyFile } from "@/lib/melodify-library";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Props = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Props) {
  const { id: rawId } = await params;
  const id = rawId.replace(/\.mp3$/iu, "");
  const track = await importedMusicTrack(id);
  const source = track?.sources.find(item => item.provider === "melodify" && item.kind === "stream");
  if (!track || !source) return Response.json({ error: "Music track not found." }, { status: 404 });
  const response = await streamMelodifyFile(request, track, source);
  return response ?? missingLibraryResponse(await importedMusicFallback(track));
}

export async function HEAD(request: Request, context: Props) {
  const response = await GET(request, context);
  return new Response(null, { status: response.status, headers: response.headers });
}
