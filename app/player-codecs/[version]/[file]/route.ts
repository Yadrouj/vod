import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { playerCodecVersion } from '@/lib/audio-compatibility';

export const runtime = 'nodejs';
const assets = new Set(['libav.wasm', 'libav-jspi.wasm', 'worker.js']);

// Both the worker and its WASM build must come from the player origin.
// Next handles HTTP compression. Sending precompressed bytes here makes the
// browser receive gzip data instead of executable JavaScript or WebAssembly.
export async function GET(_request: Request, { params }: { params: Promise<{ version: string; file: string }> }) {
  const { version, file } = await params;
  if (version !== playerCodecVersion || !assets.has(file)) return new Response(null, { status: 404 });
  const bytes = await readFile(join(process.cwd(), 'node_modules', 'libav-wasm', 'build', file));
  return new Response(new Uint8Array(bytes), { headers: {
    'Content-Type': file === 'worker.js' ? 'text/javascript; charset=utf-8' : 'application/wasm',
    'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
  } });
}
