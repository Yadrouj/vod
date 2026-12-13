export type SearchSuggestion = {
  href?:string; exactMatch?:boolean; trackCount?:number; title:string;
  persianTitle?:string|null; imdbCode:string; year:number|null; type:string;
  posterUrl:string|null; imdbRating:number|null; artists?:string[];
  updatedAt?:string|null; isFresh?:boolean;
};
export type SuggestResponse = {items?:SearchSuggestion[];artists?:SearchSuggestion[];corrections?:string[];matchedQuery?:string};

/** Keep a verified singer above films with a coincidental title match.
 * Relative cinema ordering is unchanged. */
export function mergeDiscoverySuggestions(cinema:SuggestResponse|null,music:SuggestResponse|null):SuggestResponse {
  const exact=music?.artists?.find(a=>a.exactMatch);
  return {
    matchedQuery:exact ? music?.matchedQuery : cinema?.matchedQuery || music?.matchedQuery,
    artists:exact ? [exact] : [],
    items:exact
      ? [...music?.items??[]].slice(0,6).concat((cinema?.items??[]).slice(0,8))
      : [...(cinema?.items??[]).slice(0,10),...(music?.artists??[]).slice(0,1),...(music?.items??[]).slice(0,4)],
    corrections:exact ? music?.corrections??[] : [...new Set([...(cinema?.corrections??[]),...(music?.corrections??[])])].slice(0,5),
  };
}
