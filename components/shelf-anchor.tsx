"use client";

import { useEffect } from "react";

/** The initial hash navigation can run before the streamed shelves arrive. */
export function ShelfAnchor({ id }: { id: string }) {
  useEffect(() => {
    if (location.hash === "#" + id && !window.scrollY) {
      document.getElementById(id)?.scrollIntoView({ block: "start" });
    }
  }, [id]);
  return null;
}
