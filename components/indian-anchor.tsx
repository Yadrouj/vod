"use client";

import { useEffect } from "react";

/** The initial hash navigation can run before the streamed shelves arrive. */
export function IndianAnchor() {
  useEffect(() => {
    if (location.hash === "#india" && !window.scrollY) {
      document.getElementById("india")?.scrollIntoView({ block: "start" });
    }
  }, []);
  return null;
}
