# Tagged music library

The Melodify archive is **separate from scraped catalogs**: `public/data/melodify-library.json` is merged at read time. Audio stays on the server's read-only `/music-library` mount and is streamed through `/api/music/library/<id>.mp3`; do not commit MP3s or the checkpoint database.

## Current verified inventory (2026-09-29)

The December 27 update also accepts storage-optimized MP3 copies under
`/music-library/128k/` with exactly the imported filename. The root original
takes precedence. The player identifies the smaller copy as 128 kbps and
rechecks the file on each request, including byte ranges and HEAD. The
inventory cache updates source availability without rereading the full
music index. Keep partial copies outside the catalogue filenames and publish
completed files atomically. Neither directory accepts symlinks.

## Private bulk import

The server accepts chunks for existing Melodify IDs only during a local
activation. It returns 404 by default. Use an owner-only
`data/.melodify-ingest/` directory with private `incoming/` and `ready/`
subdirectories. All three directories must have mode 0700. The only
activation file is `activation.json` (0600). Its `sha256` field contains
the lowercase SHA-256 digest of the ASCII bearer token (64 random hex
characters). Its `expiresAt` field is a Unix time in milliseconds up to
24 hours ahead. Keep the token in the sender's memory. Remove the activation
file after the batch and use a fresh token for another batch.

Send HTTPS POST requests to `/api/admin/melodify-ingest` with Bearer
authorization, Content-Type `application/octet-stream` and at most 768 KiB
per chunk. Supply `X-Track-Id`, `X-Offset`, `X-Size` and `X-File-SHA256`
for the full file. Resume from the returned offset. A completed, digest-checked
MP3 stays in `ready/` until an operator publishes it to the library under
the exact imported filename. Publish only files prepared by the approved
sender. Keep at least 11 GiB of disk space available.

- 4,990 downloaded, nonempty MP3s; no missing downloaded files.
- 18 source tags, retained as many-to-many categories.
- 1,737 artist identities in the import, including collaborative performers. Exact normalized names/aliases reuse existing singer profiles.
- These IDs already existed in the previous export. This update restores their landing-page visibility, complete artist membership/counts, artwork, and category browsing; it does not claim another 4,990 unique additions.
- Failed/pending upstream downloads are excluded. Refreshing the catalog does not restart the Melodify crawler or fetch those unavailable files.

## Refresh safely on the server

From `/home/ubuntu/vod`, after updating the app image:

```sh
set -o pipefail
python3 scripts/export-melodify-library.py \
  /home/ubuntu/Documents/projects/vahid/melodify2/library \
  | docker run --rm -i --network none \
      --user "$(id -u):$(id -g)" \
      -v "$PWD/public/data:/app/public/data" \
      --entrypoint node vod-app scripts/import-melodify-library.mjs --stdin --dry-run
```

Check counts, then repeat **without `--dry-run`** to atomically replace only the library catalog. No app restart is required: all four music caches notice library changes within 30 seconds; already-open/cached pages can take their normal page refresh interval.

The exporter reads a SQLite transaction and only includes `status=done` files actually present under `tracks/`. It exports titles, artist names, artwork, categories and filenames—not upstream signed media URLs. Empty snapshots and unexpected removal of published tracks stop the import. Investigate missing files before explicitly permitting `--allow-removals`.

For an offline metadata snapshot, use `--output=<file>` on the exporter and `--input=<file>` on the importer. Re-running an unchanged snapshot preserves IDs, import dates, catalog version and counts.

## Where users find the music

- `/music`: the **تازه‌های آرشیو** shelf and tag-category navigation.
- `/music/collections/melodify-tagged-library`: the complete tagged-library playlist, with all imported tracks in arrival order.
- `/music?added=library`: the entire imported archive, 80 tracks per page.
- `/music?category=Chill` (or any source tag): all matching tracks, with filter-preserving pagination.
- `/music/artists/<slug>`: existing and imported tracks together, including all collaborators.

`addedAt` means *new to SarvNema*, not a new release. Unknown release dates stay unknown. Homepage payloads include only 48 imported tracks (24 on the film homepage); full filters and profiles use the complete catalog.

## Verification

```sh
node --import tsx --test scripts/tests/melodify-library.test.mjs scripts/tests/music-library-merge.test.ts scripts/tests/music-refresh.test.ts
node scripts/smoke-music-library.mjs
```

The browser smoke test requires Playwright/Chrome (or `PLAYWRIGHT_MODULE` pointing to an installed module) and a local running site at `LOAD_BASE_URL`, default `http://localhost:3004`. Test production audio independently with a small `Range: bytes=0-1023` request; a valid stream returns HTTP 206 and `audio/mpeg`.
