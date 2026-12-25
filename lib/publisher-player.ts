import type { VodItem } from "./types";

const aparatPage = "https://www.aparat.com/v/";
const archivePage = "https://archive.org/details/";

export function archivePlayer(identifier: string) {
  if (typeof identifier !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/.test(identifier)) return null;
  return {
    provider: "archive",
    sourceUrl: archivePage + identifier,
    embedUrl: "https://archive.org/embed/" + identifier,
    playbackStatus: "not-tested",
  } as const;
}

/** Preserve case for older identifiers. The reviewer supplies the check date. */
export function aparatPlayer(uid: string) {
  if (typeof uid !== "string" || !/^[A-Za-z0-9]{5,12}$/.test(uid)) return null;
  return {
    provider: "aparat",
    sourceUrl: aparatPage + uid,
    embedUrl: `https://www.aparat.com/video/video/embed/videohash/${uid}/vt/frame`,
    playbackStatus: "not-tested",
  } as const;
}

/** Only a publisher's documented, HTTPS player route; never arbitrary iframes. */
export function validPublisherPlayer(value: VodItem["publisherPlayer"]) {
  if (value?.provider === "archive" && typeof value.sourceUrl === "string") {
    const expected = archivePlayer(value.sourceUrl.slice(archivePage.length));
    return expected && value.sourceUrl === expected.sourceUrl && value.embedUrl === expected.embedUrl ? value : null;
  }
  if (value?.provider === "aparat" && typeof value.sourceUrl === "string") {
    const expected = aparatPlayer(value.sourceUrl.slice(aparatPage.length));
    return expected && value.sourceUrl === expected.sourceUrl && value.embedUrl === expected.embedUrl ? value : null;
  }
  if (!value || value.provider !== "nfb") return null;
  try {
    const source = new URL(value.sourceUrl), embed = new URL(value.embedUrl);
    if (source.origin !== "https://www.nfb.ca" || source.username || source.password || source.search || source.hash || !/^\/film\/[a-z0-9_-]+\/$/.test(source.pathname)) return null;
    if (embed.href !== `${source.href}embed/player/`) return null;
    return value;
  } catch { return null; }
}
