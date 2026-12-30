# SarvNema catalog review · 30 December 2026

This incremental review used the local checkout, public listings and a separate staging directory. It left the raw archives and the production server untouched. The counts below describe local search and the music index after applying the release files.

| Catalog | Before | After |
| --- | ---: | ---: |
| Searchable films and series | 29,828 | 29,854 |
| Series | 5,525 | 5,536 |
| Music tracks | 143,683 | 143,713 |
| Music artists | 9,725 | 9,736 |
| Indian music directory entries | 41 | 65 |

The Indian directory is separate from the music index. Its 24 additions link to official Apple Music pages. The app requires a matching owner-supplied file for local playback. The 116 music index changes include 30 additions and 86 updates. HTTP headers were checked for all 164 retained source references. No music was downloaded or played during the review.

## Where the data lives

| Location | Contents |
| --- | --- |
| `public/data/vod-catalog.json`, `public/data/titles/` | Raw archive and per-title records |
| `public/data/vod-index.json`, `lib/vod-index.ts` | Base search index, additional profiles and duplicate resolution |
| `lib/data/media-refresh-2026-12-30-vod.json` | 15 films and 11 series with permanent publisher pages and 532 listed file options |
| `lib/data/familymovie-pages.json`, `lib/data/alternative-source-links.json` | Alternate publisher IDs and checked direct video links |
| `public/data/episode-metadata/tt13918446.json` | Harry Potter episode metadata from TVMaze, including two episode stills |
| `public/data/music-index.json`, `lib/data/media-refresh-2026-12-30-music.json` | Base music index and checked track updates |
| `lib/data/indian-releases.json`, `public/media/music-india/` | Indian release links, artist credits and artwork |
| `public/data/vod-news.json`, `public/data/world-box-office.json`, `lib/data/documentary-listings.json` | News, worldwide chart and documentary listings |

## Provider checks

| Provider or check | Result |
| --- | --- |
| FamilyMovie | Scanned all 771 listing summaries. Of 420 eligible alternate pages, 91 were new and 329 were already present. The app rechecks the publisher ID, title, type and year before using short-lived links. The separate detail sample collected 119 titles and had two timeouts. |
| New titles | One media range header check succeeded for each of the 26 additions. Two camera recordings were excluded. The 532 listed versions were not individually tested. |
| Harry Potter | Episodes 1 and 2 returned 20 additional FamilyMovie options, 10 per episode, all with HTTP 206 responses. The app also lists four Wizarding Center and two earlier Donyaye options. The two earlier 4K links returned HTTP 503 during review. |
| Wide alternative search | Compared 8,254 titles with multiple providers. Of 421 attempted file checks, two passed and were added. The remaining checks were inconclusive or unsuccessful when the time budget ended. |
| Moviesho, Zardfilm | All 219 sampled Moviesho media signatures matched video containers. Those URLs were already present after applying earlier updates. The curated run found 112 current records. One animation feed timed out. |
| Mihan, GloryToon, old Iranian films and public archives | Mihan yielded 570 files grouped into 322 records in 70 directories. No additional confirmed title was selected. GloryToon matched 38 existing files across 13 titles. Eight classic film lookups yielded no direct files. The public archive review returned seven references. |
| Wizarding Center and Musics-fa | Updated both parsers for changed markup. Five Musics-fa listing pages returned 91 distinct metadata records. Kept these separate from verified playback sources. |
| RozMusic, Meloobit, World of Music, Remiixbaz, Persian Classics and Aftab | Sampled recent records from all six. Reviewed 155 candidates and held back 30 conflicting artist attributions. |
| News, charts and documentaries | Updated ten news stories, 30 worldwide chart entries and ten TopFilme listings. One Google News feed was rate limited. Preserved earlier Filmekade records when Filmekade and HexDL were unreachable. |
| Unavailable or restricted | Donyaye archive and series feeds, F2MY, Bamabin, Seenta, NightMovie, OITN, Iranian box office, TMDB and some IMDb requests failed or were blocked. FJ iOS disallowed crawling. 9Movie, Movie-Chi and YekMoviez yielded no eligible public downloads. |

## Playback verification

Chrome reproduced a midstream converter failure on a synthetic 5.1 E-AC-3 video. The player now retries AAC at the same playback position. A repeated failure near that position opens recovery controls. Browsers exposing a working decoded-audio counter also detect a stopped decoder while video continues. Intentional silence, mute, buffering and seeking do not trigger this check.

Eight browser tests passed with synthetic fixtures. Range checks validate server responses. They cannot confirm the audio or language of an entire live episode.
