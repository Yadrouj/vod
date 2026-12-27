"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import type { Locale } from "@/lib/i18n";

const labels = {
  fa: ["موارد قبلی", "موارد بعدی", "فیلم‌ها و سریال‌ها"],
  hi: ["पिछले", "अगले", "फ़िल्में और सीरीज़"],
  en: ["Previous films", "Next films", "Films and series"],
};

type Props = {
  children: ReactNode; className?: string; locale: Locale; label?: string; id?: string;
};

// Scroll offsets are physical coordinates. In RTL the start is zero and
// advancing through the collection moves towards increasingly negative values.
function bounds(rail: HTMLElement) {
  const max = Math.max(0, rail.scrollWidth - rail.clientWidth);
  const rtl = getComputedStyle(rail).direction === "rtl";
  return { rtl, start: 0, end: rtl ? -max : max, max };
}

function move(rail: HTMLElement, destination: RefObject<number | null>, key: string, target?: EventTarget | null) {
  const { rtl, start, end, max } = bounds(rail);
  const left = key === "ArrowLeft";
  const direction = left ? -1 : 1;
  const edge = key === "Home" || key === "End";
  const first = rail.firstElementChild as HTMLElement | null;
  if (!first) return;
  // While a smooth scroll is running, scrollLeft only reflects the last painted
  // frame. Count rapid presses from the requested position so none are lost.
  const from = destination.current ?? rail.scrollLeft;
  const scroll = (x: number) => {
    const left = rtl ? Math.min(0, Math.max(-max, x)) : Math.max(0, Math.min(max, x));
    destination.current = left;
    rail.scrollTo({ left });
  };
  if (target instanceof HTMLElement && target !== rail && rail.contains(target)) {
    const current = target.closest<HTMLElement>("a");
    if (current && current.parentElement === rail) {
      const next = edge ? (key === "Home" ? first : rail.lastElementChild)
        : left === rtl ? current.nextElementSibling : current.previousElementSibling;
      if (next instanceof HTMLElement) {
        next.focus({ preventScroll: true });
        const frame = rail.getBoundingClientRect(), card = next.getBoundingClientRect();
        // Keep focused links clear of the overlay buttons, without scrolling the page.
        const margin = Math.min(58, Math.max(0, (frame.width - card.width) / 2));
        const shift = from - rail.scrollLeft;
        if (card.left - shift < frame.left + margin) scroll(rail.scrollLeft + card.left - frame.left - margin);
        else if (card.right - shift > frame.right - margin) scroll(rail.scrollLeft + card.right - frame.right + margin);
      }
      return;
    }
  }
  if (edge) scroll(key === "Home" ? start : end);
  else {
    const step = first.offsetWidth + (parseFloat(getComputedStyle(rail).columnGap) || 0);
    scroll(from + direction * Math.min(step, rail.clientWidth));
  }
}

export function FilmRail({ children, className = "poster-rail", label, locale, id }: Props) {
  const fallback = useId();
  const railId = id || "film-rail-" + fallback;
  const ref = useRef<HTMLDivElement>(null);
  const destination = useRef<number | null>(null);
  const [edges, setEdges] = useState(0);
  const [back, next, defaultLabel] = locale === "en" && (className === "people-rail" || className === "news-rail")
    ? ["Previous", "Next", "Items"] : labels[locale];
  const rtl = locale === "fa";

  useEffect(() => {
    const rail = ref.current;
    const viewport = rail?.parentElement;
    if (!rail || !viewport) return;
    const reset = () => { destination.current = null; };
    const update = () => {
      if (destination.current !== null && Math.abs(rail.scrollLeft - destination.current) < 1) reset();
      const { max, rtl } = bounds(rail);
      const offset = rtl ? rail.scrollLeft + max : rail.scrollLeft;
      setEdges((offset > 1 ? 1 : 0) | (offset < max - 1 ? 2 : 0));
    };
    const observer = new ResizeObserver(() => { reset(); update(); });
    observer.observe(rail);
    if (rail.firstElementChild) observer.observe(rail.firstElementChild);
    rail.addEventListener("scroll", update, { passive: true });
    rail.addEventListener("wheel", reset, { passive: true });
    update();

    const navigate = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
      const arrow = event.key === "ArrowLeft" || event.key === "ArrowRight";
      if (!arrow && event.key !== "Home" && event.key !== "End") return;
      const target = event.target;
      const focused = target instanceof Node && viewport.contains(target);
      if (!focused && !(arrow && target === document.body && viewport.matches(":hover"))) return;
      if (target instanceof HTMLElement && target.closest("input,textarea,select,[contenteditable=true]")) return;
      if (rail.scrollWidth <= rail.clientWidth + 1) return;
      event.preventDefault();
      move(rail, destination, event.key, target);
    };
    document.addEventListener("keydown", navigate);

    // Touch, wheel and trackpad gestures remain native. A mouse can also
    // grab a card and pan without accidentally following its link on release.
    let drag: { pointer: number; x: number; start: number } | undefined;
    let dragged = false;
    const down = (e: PointerEvent) => {
      reset();
      dragged = false;
      if (e.pointerType !== "mouse" || e.button !== 0 || !e.isPrimary || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (rail.scrollWidth > rail.clientWidth + 1) drag = { pointer: e.pointerId, x: e.clientX, start: rail.scrollLeft };
    };
    const pan = (e: PointerEvent) => {
      if (!drag || drag.pointer !== e.pointerId || !(e.buttons & 1)) return;
      const delta = e.clientX - drag.x;
      if (!dragged && Math.abs(delta) < 6) return;
      if (!dragged) {
        dragged = true;
        rail.setPointerCapture(e.pointerId);
        rail.dataset.dragging = "true";
      }
      rail.scrollLeft = drag.start - delta;
    };
    const up = () => { drag = undefined; delete rail.dataset.dragging; };
    const click = (e: MouseEvent) => {
      if (dragged && e.detail > 0) {
        e.preventDefault();
        e.stopPropagation();
      }
      dragged = false;
    };
    const dragStart = (event: DragEvent) => { if (drag) event.preventDefault(); };
    rail.addEventListener("pointerdown", down);
    rail.addEventListener("pointermove", pan);
    rail.addEventListener("pointerup", up);
    rail.addEventListener("pointercancel", up);
    rail.addEventListener("lostpointercapture", up);
    rail.addEventListener("dragstart", dragStart);
    rail.addEventListener("click", click, true);
    return () => {
      observer.disconnect();
      rail.removeEventListener("scroll", update);
      rail.removeEventListener("wheel", reset);
      document.removeEventListener("keydown", navigate);
      rail.removeEventListener("pointerdown", down);
      rail.removeEventListener("pointermove", pan);
      rail.removeEventListener("pointerup", up);
      rail.removeEventListener("pointercancel", up);
      rail.removeEventListener("lostpointercapture", up);
      rail.removeEventListener("dragstart", dragStart);
      rail.removeEventListener("click", click, true);
    };
  }, [children, locale]);

  return <div className="poster-rail-viewport">
    <div ref={ref} className={className} id={railId} dir={rtl ? "rtl" : "ltr"} data-film-track
      role="group" aria-label={label || defaultLabel} tabIndex={0} aria-keyshortcuts="ArrowLeft ArrowRight Home End">
      {children}
    </div>
    {!!(edges & 1) && <button className="poster-rail-arrow poster-rail-arrow-left" aria-controls={railId}
      type="button" onClick={() => move(ref.current!, destination, "ArrowLeft")} aria-label={rtl ? next : back}>
      <ChevronLeft size={23} aria-hidden />
    </button>}
    {!!(edges & 2) && <button className="poster-rail-arrow poster-rail-arrow-right" aria-controls={railId}
      type="button" onClick={() => move(ref.current!, destination, "ArrowRight")} aria-label={rtl ? back : next}>
      <ChevronRight size={23} aria-hidden />
    </button>}
  </div>;
}
