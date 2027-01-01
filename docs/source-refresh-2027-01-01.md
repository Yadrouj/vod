# SarvNema refresh, 1 January 2027

The incremental provider review ran all 20 entries in `scripts/review-all-sources.mjs`. The extra archive, documentary, chart and metadata jobs ran separately. The release bundles keep the raw catalog and the production data mounts independent.

## Classic Iranian films

The OldFarsi scan covered all 901 catalog rows across 896 distinct label URLs. It returned no direct files. OITN returned 404. In the Wikidata sample, 19 of 30 candidates matched. Existing metadata was retained.

The player lacked reviewed upload references for 37 films. Persian and bilingual searches, manual identity checks, listed runtimes and YouTube oEmbed responses yielded 32 references for 22 films. Fifteen remain unresolved. The release keeps these references separate from direct downloads and records playback as untested. Two title corrections cover زن یک شبه and مردی از جنوب شهر.

Run `npm run research-old-iranian-youtube -- --missing --persian` to check remaining titles in Persian. Omit `--persian` for bilingual searches. Review the exact title, year, runtime and publisher before adding an upload. The command only prints candidates.

## Catalog updates

| Area | Result |
| --- | --- |
| FamilyMovie | 777 summaries, 421 alternate pages including one new mapping. Two movies and two series added with 42 listed options. One HTTP range header check per title returned 206. Only permanent publisher URLs are bundled. |
| Documentary listings | Filmekade and TopFilme returned ten each. HexDL was unavailable. |
| MovieSho, Mihan, GloryToon and public archives | Ten MovieSho source records and 30 archive details, 35 Mihan profiles and seven public archive references reviewed. No additional confirmed new titles selected. |
| Music | Seven providers, 182 candidates, 240 HTTP header checks, 205 successful responses. The bundle adds 28 tracks and updates 132. No music payloads were downloaded. |
| Production regional jobs | The Iranian server reached the Donyaye archive with 27,216 titles and 49,670 links. Of 140 bounded probes, 76 reconfirmed existing sources. No links were added or replaced. News met its daily target of ten and the Iranian chart refreshed 43 films. |
| F2MY | The server retry indexed 11,392 distinct titles and checked 20 detail pages. Ten series had no direct media links. The ten remaining records include two different movies with the same IMDb ID, so the results were kept out of the release pending review. |
| Worldwide chart | The 2027 endpoint returned 400. The staging refresh retained the 2026 year label and retrieved 30 entries for that year. |

The Donyaye series feed, Bamabin, Seenta, Movie-Chi, NightMovie, TMDB and IMDb returned restrictions, errors or no usable updates. FJ iOS disallowed crawling. YekMoviez and 9Movie had no eligible direct additions. The curated pass found 111 already current records. Last good data remains in use.
