import { spawn } from "node:child_process";
import {
  copyFile,
  mkdir,
  open,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { donyayeArchiveUrl, DONYAYE_ARCHIVE_URL } from "../lib/donyaye-link-updates.mjs";

const SOURCE_URL = donyayeArchiveUrl(process.env.VOD_SOURCE_URL);
const DATA_DIR = path.resolve(process.env.VOD_DATA_DIR || path.join("public", "data"));
const WORK_DIR = path.resolve(process.env.VOD_SYNC_WORK_DIR || path.join(".media-cache", "vod-sync"));
const CATALOG_FILE = path.join(DATA_DIR, "vod-catalog.json");
const STATUS_FILE = path.join(DATA_DIR, "vod-sync-status.json");
const LOCK_FILE = path.join(WORK_DIR, "catalog-sync.lock");
const METADATA_INTERVAL_MS = Math.max(
  60 * 60 * 1000,
  Number(process.env.VOD_SYNC_METADATA_INTERVAL_MS || 24 * 60 * 60 * 1000),
);
const MIN_SOURCE_COVERAGE = Math.max(
  0.3,
  Math.min(1, Number(process.env.VOD_SYNC_MIN_SOURCE_COVERAGE || 0.65)),
);
const FORCE = process.env.VOD_SYNC_FORCE === "1";
const DRY_RUN = process.env.VOD_SYNC_DRY_RUN === "1";
// On a scheduled stop the whole group receives SIGTERM. Allow the current
// child to settle so finally can remove the run directory and sync lock.
let interrupted = false;
if (process.env.MAINTENANCE_DEADLINE) process.once("SIGTERM", () => { interrupted = true; });
const SERIES_EXPAND_CHANGED_LIMIT = Math.max(
  0,
  Number(process.env.VOD_SERIES_EXPAND_CHANGED_LIMIT || 100),
);

// Only a failed provider check can be skipped. A signal, failure to launch
// a child, missing merge report or broken build must stop publication.
class ProviderFailure extends Error {}
async function providerWarning(check) {
  try {
    await check();
    return null;
  } catch (error) {
    if (interrupted || !(error instanceof ProviderFailure)) throw error;
    console.warn("Keeping previous provider data:", error.message);
    return error.message;
  }
}

async function main() {
  await mkdir(WORK_DIR, { recursive: true });
  const lock = await acquireLock();
  if (!lock) {
    console.log("A catalog sync is already running; this cycle was skipped.");
    process.exitCode = 75;
    return;
  }

  const runId = `${new Date().toISOString().replace(/[:.]/g, "-")}-${process.pid}`;
  const runDir = path.join(WORK_DIR, runId);
  try {
    await mkdir(runDir, { recursive: true });
    const previousStatus = await readJson(STATUS_FILE);
    const sourceFile = path.join(runDir, "source.json");
    const mergeReportFile = path.join(runDir, "merge-report.json");
    const seriesSourceFile = path.join(runDir, "series-source.json");
    const seriesMergeReportFile = path.join(runDir, "series-merge-report.json");
    const movieshoSourceFile = path.join(runDir, "moviesho-source.json");
    const movieshoReportFile = path.join(runDir, "moviesho-report.json");
    const movieshoMergeReportFile = path.join(runDir, "moviesho-merge-report.json");
    const curatedSourceFile = path.join(runDir, "curated-vod-source.json");
    const curatedReportFile = path.join(runDir, "curated-vod-report.json");
    const curatedMergeReportFile = path.join(runDir, "curated-vod-merge-report.json");

    let source;
    const sourceWarning = await providerWarning(async () => {
      await run("Scrape and validate DonyayeSerial", "scripts/scrape-vod-archive.mjs", [
        SOURCE_URL,
        sourceFile,
      ]);
      source = await readCatalogHeader(sourceFile);
      validateCoverage(source, previousStatus);
    });
    const mergedFile = path.join(runDir, "catalog-merged.json");
    let movieChanges;
    let fallbackBaseline;
    if (sourceWarning) {
      // Never pass a rejected snapshot to a repair/merge step, and never
      // use the live catalog as a working file. Fail closed on first install.
      fallbackBaseline = await stat(CATALOG_FILE);
      await copyFile(CATALOG_FILE, mergedFile);
      movieChanges = emptyChanges(await readCatalogHeader(mergedFile));
      source = {
        sourceUrl: previousStatus?.sourceUrl ?? SOURCE_URL,
        totalTitles: previousStatus?.sourceTitles ?? null,
        totalLinks: previousStatus?.sourceLinks ?? null,
      };
    } else {
      const auditEnv = {};
      if (SOURCE_URL === DONYAYE_ARCHIVE_URL && source.totalTitles >= 22000) {
        try {
          await run("Refresh DonyayeSerial publisher file and episode locations", "scripts/build-donyaye-publisher.mjs", [
            sourceFile, path.join(DRY_RUN ? runDir : "data", "donyaye-publisher.json"),
          ]);
          if (!DRY_RUN && !process.env.DONYAYE_REPAIR_FAILURES_FILE) {
            try {
              await run("Check missing DonyayeSerial quality folders against publisher season listings", "scripts/expand-donyaye-folders.mjs", []);
            } catch (error) {
              console.warn("Season listing refresh incomplete:", error.message);
            }
            try {
              await run("Recheck files omitted from the current DonyayeSerial archive", "scripts/restore-donyaye-files.mjs", []);
            } catch (error) {
              console.warn("File directory refresh incomplete:", error.message);
            }
            const audit = path.join(WORK_DIR, "donyaye-audit.json");
            await run("Audit DonyayeSerial file paths and rotating playback ranges", "scripts/audit-donyaye-publisher.mjs", [audit]);
            auditEnv.DONYAYE_REPAIR_FAILURES_FILE = audit + ".failures.json";
          }
        } catch (error) {
          console.warn("DonyayeSerial location index retained:", error.message);
        }
      }
      await run("Verify changed DonyayeSerial media before updating live links", "scripts/refresh-donyaye-links.mjs", [
        sourceFile,
        path.join(DRY_RUN ? runDir : DATA_DIR, "donyaye-link-updates.json"),
        path.join(runDir, "donyaye-link-refresh-report.json"),
      ], auditEnv);
      await run("Merge fresh links without deleting archive history", "scripts/merge-vod-source-stream.mjs", [
        CATALOG_FILE,
        sourceFile,
        mergedFile,
        mergeReportFile,
      ]);
      movieChanges = await readJson(mergeReportFile);
      if (!movieChanges) throw new Error("Movie merge completed without a validation report.");
    }

    const seriesWarning = await providerWarning(() => run(
      "Check recent DonyayeSerial series and episode releases",
      "scripts/scrape-donyaye-series-feed.mjs",
      [seriesSourceFile],
      {
        DONYAYE_SERIES_FEED_CACHE:
          process.env.DONYAYE_SERIES_FEED_CACHE ||
          path.join(WORK_DIR, "series-feed-latest.json"),
      },
    ));
    const seriesSource = seriesWarning
      ? { items: [], feedWarning: seriesWarning }
      : await readJson(seriesSourceFile);
    if (!Array.isArray(seriesSource?.items)) throw new Error("Series feed produced no valid snapshot.");
    if (seriesSource.feedFallback) seriesSource.feedWarning ||= "Series feed returned a cached snapshot.";
    let catalogWithFeedsFile = mergedFile;
    let seriesChanges = emptyChanges(movieChanges);
    if (!seriesSource.feedWarning && seriesSource.items.length > 0) {
      await run("Verify newly discovered series episode links", "scripts/refresh-donyaye-links.mjs", [
        seriesSourceFile,
        path.join(DRY_RUN ? runDir : DATA_DIR, "donyaye-link-updates.json"),
        path.join(runDir, "donyaye-series-link-refresh-report.json"),
      ]);
      const seriesMergedFile = path.join(runDir, "catalog-series-merged.json");
      await run(
        "Merge recent series without deleting historical episodes",
        "scripts/merge-vod-source-stream.mjs",
        [mergedFile, seriesSourceFile, seriesMergedFile, seriesMergeReportFile],
      );
      seriesChanges = await readJson(seriesMergeReportFile);
      if (!seriesChanges) {
        throw new Error("Series merge completed without a validation report.");
      }
      catalogWithFeedsFile = seriesMergedFile;
    }
    let changes = combineChanges(movieChanges, seriesChanges);
    let expansionFile = path.join(runDir, "catalog-expanded.json");
    const expansionReportFile = path.join(runDir, "expansion-report.json");
    const expansionIdsFile = path.join(runDir, "series-refresh-ids.json");
    const expansionIds = Array.from(
      new Set([
        ...(changes.addedIds ?? []),
        ...(changes.updatedIds ?? []).slice(0, SERIES_EXPAND_CHANGED_LIMIT),
      ]),
    );
    await writeFile(expansionIdsFile, JSON.stringify(expansionIds));
    const expansionWarning = sourceWarning && seriesSource.feedWarning
      ? "Series directories skipped because both DonyayeSerial checks failed."
      : await providerWarning(() => run(
          "Refresh recent and changed series episode directories",
          "scripts/expand-series-episode-links.mjs",
          [catalogWithFeedsFile, expansionFile, expansionReportFile],
          {
            VOD_SERIES_EXPAND_IDS_FILE: expansionIdsFile,
            VOD_SERIES_EXPAND_RECENT_LIMIT:
              process.env.VOD_SERIES_EXPAND_RECENT_LIMIT || "240",
            VOD_SERIES_EXPAND_CACHE:
              process.env.VOD_SERIES_EXPAND_CACHE ||
              path.join(WORK_DIR, "series-expansion-cache.json"),
            VOD_SERIES_EXPAND_CACHE_MAX_AGE_MS:
              process.env.VOD_SERIES_EXPAND_CACHE_MAX_AGE_MS || "21600000",
            VOD_SERIES_EXPAND_CONCURRENCY:
              process.env.VOD_SERIES_EXPAND_CONCURRENCY || "2",
            VOD_SERIES_FETCH_TIMEOUT_MS: process.env.VOD_SERIES_FETCH_TIMEOUT_MS || "6000",
            VOD_SERIES_EXPAND_LIMIT: process.env.VOD_SERIES_EXPAND_LIMIT || "100",
          },
        ));
    if (expansionWarning) expansionFile = catalogWithFeedsFile;
    const expansion = expansionWarning ? { changedItems: 0, warning: expansionWarning } : await readJson(expansionReportFile);
    if (!expansion) throw new Error("Series expansion completed without a validation report.");

    const movieshoWarning = await providerWarning(() => run(
      "Check Moviesho 2025/2026 movies and series with exact IMDb evidence",
      "scripts/scrape-moviesho-source.mjs",
      [expansionFile, movieshoSourceFile, movieshoReportFile],
      {
        MOVIESHO_MATCH_CACHE:
          process.env.MOVIESHO_MATCH_CACHE || path.join(WORK_DIR, "moviesho-match-cache.json"),
        MOVIESHO_MOVIE_GROUP_LIMIT: process.env.MOVIESHO_MOVIE_GROUP_LIMIT || "120",
        MOVIESHO_SERIES_LIMIT: process.env.MOVIESHO_SERIES_LIMIT || "40",
      },
    ));
    const movieshoSource = movieshoWarning ? { items: [] } : await readJson(movieshoSourceFile);
    const moviesho = movieshoWarning ? { warning: movieshoWarning } : await readJson(movieshoReportFile);
    if (!movieshoSource || !moviesho) {
      throw new Error("Moviesho scan completed without a validation report.");
    }
    let catalogAfterSourcesFile = expansionFile;
    let movieshoChanges = emptyChanges(changes);
    if ((movieshoSource.items?.length ?? 0) > 0) {
      const movieshoMergedFile = path.join(runDir, "catalog-moviesho-merged.json");
      await run(
        "Merge only newly matched Moviesho titles",
        "scripts/merge-vod-source-stream.mjs",
        [expansionFile, movieshoSourceFile, movieshoMergedFile, movieshoMergeReportFile],
      );
      movieshoChanges = await readJson(movieshoMergeReportFile);
      if (!movieshoChanges) {
        throw new Error("Moviesho merge completed without a validation report.");
      }
      catalogAfterSourcesFile = movieshoMergedFile;
      changes = combineChanges(changes, movieshoChanges);
    }
    const curatedWarning = await providerWarning(() => run(
      "Review curated Moviesho and ZardFilm categories for new or refreshed links",
      "scripts/scrape-curated-vod-sources.mjs",
      [],
      {
        CURATED_VOD_CATALOG: process.env.CURATED_VOD_CATALOG || catalogAfterSourcesFile,
        CURATED_VOD_OUTPUT: curatedSourceFile,
        CURATED_VOD_REPORT: curatedReportFile,
        CURATED_VOD_CACHE: process.env.CURATED_VOD_CACHE || path.join(WORK_DIR, "curated-vod-cache.json"),
        CURATED_VOD_CONCURRENCY: process.env.CURATED_VOD_CONCURRENCY || "2",
        CURATED_VOD_REQUEST_GAP_MS: process.env.CURATED_VOD_REQUEST_GAP_MS || "350",
        // Daily runs review recently modified posts, not the entire historical archive.
        // Explicit zero values still permit an intentional deep refresh.
        CURATED_VOD_PAGE_LIMIT: process.env.CURATED_VOD_PAGE_LIMIT ?? "2",
        CURATED_VOD_DETAIL_LIMIT: process.env.CURATED_VOD_DETAIL_LIMIT ?? "120",
      },
    ));
    const curated = curatedWarning ? { warning: curatedWarning } : await readJson(curatedReportFile);
    const curatedSource = curatedWarning ? { items: [] } : await readJson(curatedSourceFile);
    if (!curated || !curatedSource) {
      throw new Error("Curated source review completed without a validation report.");
    }
    let curatedChanges = emptyChanges(changes);
    if ((curatedSource.items?.length ?? 0) > 0) {
      await run("Verify alternative playback providers", "scripts/refresh-alternative-sources.mjs", [
        curatedSourceFile,
        path.join(DRY_RUN ? runDir : DATA_DIR, "alternative-source-links.json"),
        path.join(runDir, "alternative-verification-report.json"),
      ]);
      const curatedMergedFile = path.join(runDir, "catalog-curated-merged.json");
      await run(
        "Merge verified curated source links and timestamps",
        "scripts/merge-curated-vod-source.mjs",
        [catalogAfterSourcesFile, curatedSourceFile, curatedMergedFile, curatedMergeReportFile],
      );
      curatedChanges = await readJson(curatedMergeReportFile);
      if (!curatedChanges) throw new Error("Curated source merge completed without a validation report.");
      catalogAfterSourcesFile = curatedMergedFile;
      changes = combineChanges(changes, curatedChanges);
    }
    const metadataDue =
      FORCE ||
      !previousStatus?.metadataEnrichedAt ||
      Date.now() - Date.parse(previousStatus.metadataEnrichedAt) >= METADATA_INTERVAL_MS;
    const partial = Boolean(sourceWarning || seriesSource.feedWarning || expansionWarning || movieshoWarning || curatedWarning);
    const shouldPublish =
      changes.added > 0 ||
      changes.updated > 0 ||
      expansion.changedItems > 0 ||
      (!sourceWarning && metadataDue);
    // Always describe the current check, including an unchanged catalog or
    // a fallback to an old series snapshot after a network failure.
    const review = {
      ok: true,
      error: null,
      dryRun: DRY_RUN,
      sourceUrl: source.sourceUrl,
      sourceTitles: source.totalTitles,
      sourceLinks: source.totalLinks,
      sourceWarning,
      seriesFeedTitles: seriesSource.totalTitles ?? 0,
      seriesFeedLinks: seriesSource.totalLinks ?? 0,
      seriesFeed: {
        sourceUrl: seriesSource.sourceUrl ?? null,
        checkedAt: seriesSource.feedCheckAt ?? seriesSource.scrapedAt ?? null,
        sourceSnapshotAt: seriesSource.scrapedAt ?? null,
        fallback: Boolean(seriesSource.feedFallback),
        warning: seriesSource.feedWarning ?? null,
      },
      partial,
      state: partial ? "partial" : "completed",
      moviesho, movieshoChanges, curated, curatedChanges, changes, expansion,
    };
    if (review.partial) process.exitCode = 1;

    if (!shouldPublish) {
      await writeStatus({
        ...review,
        checkedAt: new Date().toISOString(),
        message: partial ? "Some provider checks failed; no fresh catalog changes were found." : "Source checked; no catalog changes were found.",
      });
      console.log(
        JSON.stringify({ published: false, metadataDue, changes: changeSummary(changes), expansion }, null, 2),
      );
      return;
    }

    const imdbFile = path.join(runDir, "catalog-imdb.json");
    const apiFile = path.join(runDir, "catalog-api.json");
    const idsFile = path.join(runDir, "new-imdb-ids.json");
    const indexFile = path.join(runDir, "vod-index.json");
    const homeFile = path.join(runDir, "vod-home.json");
    const oldIranianFile = path.join(runDir, "vod-old-iranian.json");
    const identitiesFile = path.join(runDir, "vod-identities.json");
    const titleMapFile = path.join(runDir, "title-map.json");
    const titlesDir = path.join(runDir, "titles");
    const peopleFile = path.join(runDir, "vod-people.json");
    const topPeopleFile = path.join(runDir, "vod-top-people.json");

    let finalCatalogFile = catalogAfterSourcesFile;
    let metadataEnrichedAt = previousStatus?.metadataEnrichedAt ?? null;
    if (metadataDue || changes.added > 0) {
      await run("Refresh official IMDb title data", "scripts/enrich-vod-imdb.mjs", [
        catalogAfterSourcesFile,
        imdbFile,
      ]);
      finalCatalogFile = imdbFile;
      metadataEnrichedAt = new Date().toISOString();
    }

    const imdbAddedIds = changes.addedIds.filter((id) => /^tt\d{5,12}$/i.test(String(id)));
    if (imdbAddedIds.length > 0 && process.env.VOD_SYNC_SKIP_API !== "1") {
      await writeFile(idsFile, JSON.stringify(imdbAddedIds));
      await run(
        "Fetch rich metadata for newly discovered titles",
        "scripts/enrich-vod-api.mjs",
        [finalCatalogFile, apiFile],
        {
          IMDB_API_IDS_FILE: idsFile,
          // Large archive catch-ups can contain thousands of titles. Do not
          // let an unavailable metadata API exhaust the nightly link budget.
          IMDB_API_LIMIT: process.env.VOD_SYNC_API_LIMIT || "50",
          IMDB_API_RETRIES: process.env.IMDB_API_RETRIES || "1",
          IMDB_API_TIMEOUT_MS: process.env.IMDB_API_TIMEOUT_MS || "12000",
        },
      );
      finalCatalogFile = apiFile;
    }

    // Preserve prior canonical IDs and let browse reuse the new title manifest.
    // Stage all indexes, including the old Iranian collection, before publishing.
    await copyFile(path.join(DATA_DIR, "vod-identities.json"), identitiesFile).catch(error => {
      if (error.code !== "ENOENT") throw error;
    });
    await run("Build per-title pages", "scripts/build-vod-title-files.mjs", [
      finalCatalogFile, titlesDir, titleMapFile, identitiesFile,
    ]);
    await run("Build browse and landing indexes", "scripts/build-vod-index.mjs", [
      finalCatalogFile, indexFile, homeFile, oldIranianFile,
    ]);
    await run("Build cast index", "scripts/build-vod-people-index.mjs", [finalCatalogFile, peopleFile]);
    await run("Build top cast rail", "scripts/build-vod-top-people.mjs", [
      peopleFile,
      topPeopleFile,
    ]);

    if (!DRY_RUN) {
      if (interrupted) throw new Error("Video refresh interrupted");
      if (fallbackBaseline) {
        const current = await stat(CATALOG_FILE);
        if (current.ino !== fallbackBaseline.ino || current.size !== fallbackBaseline.size ||
            current.mtimeMs !== fallbackBaseline.mtimeMs) {
          throw new Error("The live catalog changed during fallback. Discarding the staged copy.");
        }
      }
      await replaceDirectory(titlesDir, path.join(DATA_DIR, "titles"));
      for (const [sourcePath, targetName] of [
        [titleMapFile, "title-map.json"],
        [identitiesFile, "vod-identities.json"],
        [indexFile, "vod-index.json"],
        [homeFile, "vod-home.json"],
        [oldIranianFile, "vod-old-iranian.json"],
        [peopleFile, "vod-people.json"],
        [topPeopleFile, "vod-top-people.json"],
        [finalCatalogFile, "vod-catalog.json"],
      ]) {
        if (interrupted) throw new Error("Video refresh interrupted");
        await replaceFile(sourcePath, path.join(DATA_DIR, targetName));
      }
    }

    const completedAt = new Date().toISOString();
    const finalSummary = await readCatalogHeader(finalCatalogFile);
    await writeStatus({
      ...review,
      checkedAt: completedAt,
      publishedAt: DRY_RUN ? previousStatus?.publishedAt ?? null : completedAt,
      metadataEnrichedAt,
      catalogTitles: finalSummary.totalTitles,
      catalogLinks: finalSummary.totalLinks,
      message: DRY_RUN
        ? "Sync validated in dry-run mode; production data was not replaced."
        : "Catalog, title pages, search indexes and cast indexes were published atomically.",
    });
    console.log(
      JSON.stringify({ published: !DRY_RUN, metadataDue, changes: changeSummary(changes), expansion }, null, 2),
    );
  } catch (error) {
    await writeStatus({
      ok: false,
      state: "failed",
      message: null,
      checkedAt: new Date().toISOString(),
      error: error instanceof Error ? error.message : String(error),
    }).catch(() => undefined);
    throw error;
  } finally {
    await rm(runDir, { recursive: true, force: true }).catch(() => undefined);
    await lock.close().catch(() => undefined);
    await unlink(LOCK_FILE).catch(() => undefined);
  }
}

function emptyChanges(base = {}) {
  return {
    added: 0,
    updated: 0,
    unchanged: 0,
    preserved: 0,
    addedIds: [],
    updatedIds: [],
    totalTitles: Number(base.totalTitles ?? 0),
    totalLinks: Number(base.totalLinks ?? 0),
  };
}

function combineChanges(first, second) {
  return {
    added: Number(first.added ?? 0) + Number(second.added ?? 0),
    updated: Number(first.updated ?? 0) + Number(second.updated ?? 0),
    unchanged: Number(first.unchanged ?? 0) + Number(second.unchanged ?? 0),
    preserved: Number(second.preserved ?? first.preserved ?? 0),
    addedIds: Array.from(new Set([...(first.addedIds ?? []), ...(second.addedIds ?? [])])),
    updatedIds: Array.from(
      new Set([...(first.updatedIds ?? []), ...(second.updatedIds ?? [])]),
    ),
    totalTitles: Number(second.totalTitles ?? first.totalTitles ?? 0),
    totalLinks: Number(second.totalLinks ?? first.totalLinks ?? 0),
  };
}

function changeSummary(changes) {
  return {
    ...changes,
    addedIds: undefined,
    updatedIds: undefined,
    addedIdCount: changes.addedIds?.length ?? 0,
    updatedIdCount: changes.updatedIds?.length ?? 0,
  };
}

function validateCoverage(source, previousStatus) {
  const sourceTitles = Number(source.totalTitles ?? 0);
  const sourceLinks = Number(source.totalLinks ?? 0);
  // The public catalog is multi-source (F2MY, Moviesho, ZardFilm and more),
  // while this archive is only DonyayeSerial. Comparing it with the complete
  // catalog rejects a healthy source whenever other providers have increased
  // the catalog size. The safety check must compare like-for-like snapshots.
  const previousSourceTitles = Number(previousStatus?.sourceTitles ?? 0);
  const previousSourceLinks = Number(previousStatus?.sourceLinks ?? 0);

  if (sourceTitles < 100 || sourceLinks < 1_000) {
    throw new ProviderFailure(`Source validation failed: ${sourceTitles} titles / ${sourceLinks} links.`);
  }
  if (
    process.env.ALLOW_LARGE_ARCHIVE_SHRINK !== "1" &&
    ((previousSourceTitles > 0 && sourceTitles < previousSourceTitles * MIN_SOURCE_COVERAGE) ||
      (previousSourceLinks > 0 && sourceLinks < previousSourceLinks * MIN_SOURCE_COVERAGE))
  ) {
    throw new ProviderFailure(
      `Source coverage is unsafe (${sourceTitles}/${sourceLinks} vs ${previousSourceTitles || "no"} previous source titles / ${previousSourceLinks || "no"} previous source links). Existing data was preserved.`,
    );
  }
}

async function readCatalogHeader(file) {
  const handle = await open(file, "r");
  try {
    const buffer = Buffer.alloc(128 * 1024);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    const header = buffer.subarray(0, bytesRead).toString("utf8");
    const totalTitles = Number(/"totalTitles"\s*:\s*(\d+)/.exec(header)?.[1] ?? 0);
    const totalLinks = Number(/"totalLinks"\s*:\s*(\d+)/.exec(header)?.[1] ?? 0);
    const sourceMatch = /"sourceUrl"\s*:\s*("(?:\\.|[^"\\])*")/.exec(header)?.[1];
    if (!totalTitles || !totalLinks) {
      throw new Error(`Could not read catalog summary from ${file}.`);
    }
    return {
      totalTitles,
      totalLinks,
      sourceUrl: sourceMatch ? JSON.parse(sourceMatch) : null,
    };
  } finally {
    await handle.close();
  }
}

async function run(label, script, args, extraEnv = {}) {
  if (interrupted) throw new Error("Video refresh interrupted");
  console.log(`\n== ${label} ==`);
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, ...args], {
      cwd: process.cwd(),
      env: { ...process.env, ...extraEnv },
      stdio: "inherit",
      windowsHide: true,
    });
    const timeout = setTimeout(() => {
      child.kill();
      reject(new ProviderFailure(`${label} timed out.`));
    }, Number(process.env.VOD_SYNC_STEP_TIMEOUT_MS || 45 * 60 * 1000));
    child.once("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    child.once("exit", (code, signal) => {
      clearTimeout(timeout);
      if (interrupted) reject(new Error("Video refresh interrupted"));
      else if (code === 0) resolve();
      else if (signal) reject(new Error(`${label} interrupted (${signal}).`));
      else reject(new ProviderFailure(`${label} failed (exit ${code}).`));
    });
  });
}

async function replaceFile(source, target) {
  await mkdir(path.dirname(target), { recursive: true });
  const incoming = `${target}.incoming-${process.pid}`;
  await copyFile(source, incoming);
  // Rename replaces a regular file atomically: never remove the live version first.
  await rename(incoming, target);
}

async function replaceDirectory(source, target) {
  await mkdir(target, { recursive: true });
  // Keep live title pages available even if the maintenance deadline interrupts publication.
  for (const entry of await readdir(source, { withFileTypes: true })) {
    if (interrupted) throw new Error("Video refresh interrupted");
    if (entry.isFile() && entry.name.endsWith(".json")) await replaceFile(path.join(source, entry.name), path.join(target, entry.name));
  }
}

async function acquireLock() {
  try {
    const handle = await open(LOCK_FILE, "wx");
    await handle.writeFile(JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }));
    return handle;
  } catch (error) {
    if (error?.code !== "EEXIST") throw error;
    const lockStat = await stat(LOCK_FILE).catch(() => null);
    if (lockStat && Date.now() - lockStat.mtimeMs > 2 * 60 * 60 * 1000) {
      await unlink(LOCK_FILE).catch(() => undefined);
      const handle = await open(LOCK_FILE, "wx");
      await handle.writeFile(JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }));
      return handle;
    }
    return null;
  }
}

async function readJson(file) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch {
    return null;
  }
}

async function writeStatus(value) {
  const previous = await readJson(STATUS_FILE);
  const payload = { ...(previous ?? {}), ...value };
  // A dry run must not advance live coverage or metadata checkpoints.
  const target = DRY_RUN ? path.join(WORK_DIR, "dry-run-status.json") : STATUS_FILE;
  const temporary = `${target}.tmp-${process.pid}`;
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(temporary, JSON.stringify(payload, null, 2));
  await rename(temporary, target);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
