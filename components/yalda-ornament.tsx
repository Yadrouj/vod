import { yaldaOrnament } from "@/lib/yalda";

/** Decoration never changes the accessible name or the click target. */
export function YaldaOrnament({ id }: { id: string }) {
  return <span data-yalda-ornament={yaldaOrnament(id)} aria-hidden="true" />;
}
