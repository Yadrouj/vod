import { decodeEpisodeText, loadEpisodeMetadata } from '@/lib/episode-metadata';

type Params = { id: string; season: string; episode: string };

export async function GET(_request: Request, { params }: { params: Promise<Params> }) {
  const { id, season, episode } = await params;
  if (!/^tt\d{1,12}$/.test(id) || !/^[1-9]\d{0,2}$/.test(season) || !/^[1-9]\d{0,2}$/.test(episode))
    return new Response(null, { status: 404 });
  const rows = await loadEpisodeMetadata(id, Number(season), { savedOnly: true });
  const row = rows.find(e => e.episode === Number(episode));
  if (!row) return new Response(null, { status: 404, headers: { 'Cache-Control': 'public, max-age=60' } });
  return Response.json({
    title: decodeEpisodeText(row.title || ''), summary: decodeEpisodeText(row.summary || '').slice(0, 360) || null,
    image: row.imageUrl, position: row.imagePosition, fit: row.imageFit,
  }, { headers: { 'Cache-Control': 'public, max-age=3600' } });
}
