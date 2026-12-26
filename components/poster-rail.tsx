import { PosterCard } from "@/components/poster-card";
import { FilmRail } from "@/components/poster-rail-controls";
import type { Locale } from "@/lib/i18n";
import type { VodCard } from "@/lib/types";

export function PosterRail({ items, locale, href, label }: { items: VodCard[]; locale: Locale; href: string; label?: string }) {
  const visibleItems = items.slice(0, 12);
  const railId = `poster-rail-${stableHash(`${href}:${visibleItems[0]?.imdbCode ?? "empty"}`)}`;

  return (
    <FilmRail id={railId} locale={locale} label={label}>
      {visibleItems.map((item) => (
        <PosterCard key={item.imdbCode || item.id} item={item} locale={locale} />
      ))}
    </FilmRail>
  );
}

function stableHash(value: string) {
  let hash = 5381;
  for (let index = 0; index < value.length; index += 1) hash = (hash * 33) ^ value.charCodeAt(index);
  return (hash >>> 0).toString(36);
}
