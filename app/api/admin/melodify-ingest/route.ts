import { receiveMelodifyChunk } from "@/lib/melodify-ingest";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  return receiveMelodifyChunk(request);
}
