import type { VodCard } from "./types";
import { TypoSearchIndex } from "./typo-search";
import { currentSearchMetadata, type SearchMetadata } from './vod-search-metadata';

const indexes = new WeakMap<VodCard[], {metadata:SearchMetadata;index:TypoSearchIndex<VodCard>}>();
export function vodSearchMatcher(items: VodCard[]) {
  const metadata=currentSearchMetadata(),cached=indexes.get(items);
  let index=cached?.metadata===metadata?cached.index:undefined;
  if (!index) {
    index = new TypoSearchIndex(items.map(item => {
      const extra = metadata[item.imdbCode] ?? metadata[item.id];
      const names = [item.title, item.persianTitle ?? '', ...(extra?.aliases ?? []), ...(extra?.people ?? [])];
      return {
      item,
      names,
      text: [item.title, item.persianTitle, item.imdbCode, ...item.genres, ...item.countries, ...item.languages,
        ...(item.persianGenres ?? []), ...(item.persianCountries ?? []), ...(item.persianLanguages ?? []), ...names].filter(Boolean).join(" "),
    };}));
    indexes.set(items, {metadata,index});
  }
  return index;
}
export function matchVodSearch(items: VodCard[], query: string) { return vodSearchMatcher(items).search(query); }
