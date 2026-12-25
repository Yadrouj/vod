"use client";

import { Check, Copy, Globe2, Headphones, Link2, LockKeyhole, Plus, Radio, Search, Share2, UsersRound } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ResponsiveDialog } from "@/components/responsive-dialog";
import type { Socket } from "socket.io-client";
import { sizedImageUrl } from "@/lib/image-url";
import type { Locale } from "@/lib/i18n";
import { newPartyProfile, readPartyProfile, savePartyProfile } from "@/lib/watch-party-profile";
import type { PartyMedia, PartyProfile, PartyRoomVisibility } from "@/lib/watch-party-types";
import { WatchTogetherMark } from "@/components/watch-together-mark";
import { contentRestriction, restrictionMessage } from '@/lib/content-restrictions.mjs';
import { showAppMessage } from '@/lib/app-messages';
import { localPartyInvite, publicPartyInvite } from '@/lib/party-invite-url';

export type WatchTogetherPreset = {
  itemId: string;
  title: string;
  posterUrl?: string | null;
};

type Suggestion = {
  title: string;
  imdbCode: string;
  year: number | null;
  type: string;
  posterUrl: string | null;
  imdbRating: number | null;
};

type CreateRoomResult = {
  ok: boolean;
  roomId?: string;
  inviteToken?: string;
  error?: string;
};

type Placement = "floating" | "inline" | "player" | "dock";
type Experience = "watch" | "listen";

const copyByLocale = {
  hi: {
    button: "साथ देखें",
    buttonHint: "रूम बनाएँ",
    eyebrow: "साथ देखें",
    title: "साथ देखने के लिए रूम बनाएँ",
    description: "फ़िल्म या सीरीज़ चुनें और दोस्तों को निजी लिंक भेजें। साथ देखते हुए चैट करें और प्रतिक्रियाएँ दें।",
    searchLabel: "फ़िल्म या सीरीज़ चुनें",
    searchPlaceholder: "अंग्रेज़ी में नाम या IMDb आईडी खोजें…",
    selected: "रूम के लिए चुना गया",
    change: "चयन बदलें",
    profile: "रूम प्रोफ़ाइल",
    editProfile: "बदलें",
    namePlaceholder: "दिखने वाला नाम",
    avatarPlaceholder: "प्रोफ़ाइल फ़ोटो का URL (वैकल्पिक)",
    sync: "सबके लिए एक साथ",
    host: "होस्ट का नियंत्रण",
    social: "चैट और प्रतिक्रियाएँ",
    create: "रूम बनाएँ और बुलाएँ",
    creating: "रूम बन रहा है…",
    cancel: "रद्द करें",
    ready: "आपका रूम तैयार है",
    readyText: "निजी लिंक शेयर करें, फिर रूम में जाएँ। लिंक वाला कोई भी व्यक्ति शामिल हो सकता है।",
    copyLink: "निमंत्रण लिंक कॉपी करें",
    copied: "लिंक कॉपी हो गया",
    share: "रूम शेयर करें",
    enter: "रूम में जाएँ",
    chooseError: "पहले फ़िल्म या सीरीज़ चुनें।",
    profileError: "रूम बनाने के लिए अपना नाम लिखें।",
    mediaError: "अभी इस शीर्षक का कोई लिंक उपलब्ध नहीं है।",
    createError: "रूम नहीं बन सका। फिर कोशिश करें।",
    titleStep: "चयन",
    profileStep: "प्रोफ़ाइल",
    inviteStep: "निमंत्रण",
  },
  en: {
    button: "Watch together",
    buttonHint: "Create a room",
    eyebrow: "WATCH TOGETHER",
    title: "Start a synchronized watch room",
    description: "Pick a title, create a private link, and watch every second together with chat and live reactions.",
    searchLabel: "Choose a movie or series",
    searchPlaceholder: "Search by English title or IMDb ID…",
    selected: "Selected for the room",
    change: "Change title",
    profile: "Room profile",
    editProfile: "Edit",
    namePlaceholder: "Your display name",
    avatarPlaceholder: "Avatar URL (optional)",
    sync: "Second-perfect sync",
    host: "Host controls",
    social: "Chat & reactions",
    create: "Create room & invite",
    creating: "Creating secure room…",
    cancel: "Cancel",
    ready: "Your room is ready",
    readyText: "Share this private link, then enter the room. Anyone with the link can join.",
    copyLink: "Copy invite link",
    copied: "Link copied",
    share: "Share room",
    enter: "Enter room",
    chooseError: "Choose a movie or series first.",
    profileError: "Enter a display name to create the room.",
    mediaError: "This title does not have a playable source right now.",
    createError: "The room could not be created. Please try again.",
    titleStep: "Title",
    profileStep: "Profile",
    inviteStep: "Invite",
  },
  fa: {
    button: "تماشای همزمان",
    buttonHint: "ساخت اتاق",
    eyebrow: "WATCH TOGETHER",
    title: "یک اتاق تماشای همزمان بساز",
    description: "فیلم را انتخاب کن، لینک خصوصی بساز و همراه دوستانت با چت و ری‌اکشن دقیقاً همزمان تماشا کن.",
    searchLabel: "انتخاب فیلم یا سریال",
    searchPlaceholder: "نام انگلیسی فیلم، سریال یا IMDb ID…",
    selected: "انتخاب‌شده برای اتاق",
    change: "تغییر عنوان",
    profile: "پروفایل اتاق",
    editProfile: "ویرایش",
    namePlaceholder: "نام نمایشی شما",
    avatarPlaceholder: "لینک آواتار (اختیاری)",
    sync: "همگام تا ثانیه",
    host: "کنترل میزبان",
    social: "چت و ری‌اکشن",
    create: "ساخت اتاق و دعوت",
    creating: "در حال ساخت اتاق امن…",
    cancel: "انصراف",
    ready: "اتاق شما آماده است",
    readyText: "لینک خصوصی را برای دوستانت بفرست و سپس وارد اتاق شو. هرکس لینک را داشته باشد می‌تواند وارد شود.",
    copyLink: "کپی لینک دعوت",
    copied: "لینک کپی شد",
    share: "اشتراک‌گذاری اتاق",
    enter: "ورود به اتاق",
    chooseError: "اول یک فیلم یا سریال انتخاب کن.",
    profileError: "برای ساخت اتاق یک نام نمایشی وارد کن.",
    mediaError: "در حال حاضر لینک قابل پخشی برای این عنوان پیدا نشد.",
    createError: "ساخت اتاق انجام نشد؛ دوباره تلاش کن.",
    titleStep: "انتخاب فیلم",
    profileStep: "پروفایل",
    inviteStep: "دعوت",
  },
} as const;

export function WatchTogetherLauncher({
  locale,
  placement = "floating",
  preset,
  media,
  label,
  experience = "watch",
}: {
  locale: Locale;
  placement?: Placement;
  preset?: WatchTogetherPreset;
  media?: PartyMedia;
  label?: string;
  experience?: Experience;
}) {
  const pathname = usePathname();
  // The global launcher lives in the root layout. Resolve its purpose from
  // the current route so music never exposes a misleading watch label.
  const effectiveExperience: Experience = experience === "listen" || (experience === "watch" && pathname?.startsWith("/music"))
    ? "listen"
    : "watch";
  const socketRef = useRef<Socket | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const builderRef = useRef<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Suggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [selected, setSelected] = useState<Suggestion | null>(null);
  const [resolvedMedia, setResolvedMedia] = useState<PartyMedia | null>(null);
  const [savedProfile, setSavedProfile] = useState<PartyProfile | null>(null);
  const [editingProfile, setEditingProfile] = useState(false);
  const [name, setName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [inviteUrl, setInviteUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [visibility, setVisibility] = useState<PartyRoomVisibility>("private");
  const baseText = copyByLocale[locale];
  const text = effectiveExperience === "listen"
    ? {
      ...baseText,
      button: "Listen together",
      buttonHint: "Create a listening room",
      eyebrow: "LISTEN TOGETHER",
      title: "Start a synchronized listening room",
      description: "Create a private link and hear every beat together. Voice, push-to-talk, chat, reactions, and camera are ready when your friends join.",
      searchLabel: "Selected track",
      selected: "Selected for the listening room",
      sync: "Beat-perfect sync",
      host: "Host DJ controls",
      social: "Voice, chat & reactions",
      create: "Create listening room & invite",
      creating: "Setting up the listening room…",
      readyText: "Share this private link, then join the room. Everyone hears the same moment, with voice and reactions ready.",
      chooseError: "Choose a track first.",
      mediaError: "This track does not have a playable source right now.",
      titleStep: "Track",
      searchPlaceholder: "Search for a track or artist…",
      ...(locale === "hi" ? {
        button: "साथ सुनें",
        buttonHint: "संगीत रूम बनाएँ",
        eyebrow: "साथ सुनें",
        title: "साथ सुनने के लिए रूम बनाएँ",
        description: "गाना चुनें, रूम बनाएँ और दोस्तों को लिंक भेजें। साथ सुनते हुए बातें करें।",
        searchLabel: "गाना चुनें",
        searchPlaceholder: "गाना या कलाकार खोजें…",
        selected: "रूम के लिए चुना गाना",
        change: "गाना बदलें",
        sync: "सबके लिए एक साथ",
        host: "संगीत का नियंत्रण होस्ट के पास",
        social: "आवाज़, चैट और प्रतिक्रियाएँ",
        create: "संगीत रूम बनाएँ और बुलाएँ",
        creating: "संगीत रूम बन रहा है…",
        readyText: "निजी लिंक शेयर करें और रूम में जाएँ। सब मिलकर एक ही गाना सुन सकेंगे।",
        chooseError: "पहले गाना चुनें।",
        mediaError: "अभी इस गाने का कोई लिंक उपलब्ध नहीं है।",
        titleStep: "गाना",
      } : locale === "fa" ? {
        button: "شنیدن همزمان",
        buttonHint: "ساخت اتاق موسیقی",
        eyebrow: "شنیدن همزمان",
        title: "یک اتاق شنیدن همزمان بساز",
        description: "آهنگ را انتخاب کن، اتاق بساز و لینک دعوت را بفرست؛ با دوستانت همزمان گوش بده و گپ بزن.",
        searchLabel: "انتخاب آهنگ",
        searchPlaceholder: "نام آهنگ یا خواننده…",
        selected: "آهنگ انتخاب‌شده برای اتاق",
        change: "تغییر آهنگ",
        sync: "همگام با ضرب آهنگ",
        host: "کنترل موسیقی با میزبان",
        social: "صدا، چت و ری‌اکشن",
        create: "ساخت اتاق موسیقی و دعوت",
        creating: "در حال ساخت اتاق موسیقی…",
        readyText: "لینک را برای دوستانت بفرست؛ وارد اتاق شوید و از همان لحظه باهم گوش بدهید.",
        chooseError: "اول یک آهنگ انتخاب کن.",
        mediaError: "در حال حاضر لینک قابل پخشی برای این آهنگ پیدا نشد.",
        titleStep: "انتخاب آهنگ",
      } : {}),
    }
    : baseText;

  useEffect(() => () => {
    socketRef.current?.disconnect();
  }, []);

  useEffect(() => {
    if (!media || !['inline', 'player'].includes(placement) || new URLSearchParams(window.location.search).get('together') !== '1') return;
    openLauncher();
    // The landing link opens the invitation once; changing a source should not reopen it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const normalized = query.trim();
    if (!open || selected || normalized.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      fetch(`${effectiveExperience === "listen" ? "/api/music/search" : "/api/suggest"}?q=${encodeURIComponent(normalized)}`, { signal: controller.signal })
        .then((response) => response.json())
        .then((data: { items?: Suggestion[] }) => {
          setResults((data.items ?? []).slice(0, 6));
          setSearching(false);
        })
        .catch((reason: unknown) => {
          if ((reason as { name?: string })?.name !== "AbortError") {
            setResults([]);
            setSearching(false);
          }
        });
    }, 180);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [effectiveExperience, open, query, selected]);

  if (placement === "floating" && (pathname === "/" || pathname.startsWith("/watch/"))) return null;
  if (placement === "floating" && pathname.startsWith("/watch-together/")) return null;

  function openLauncher() {
    if (contentRestriction(media ?? preset)) {
      showAppMessage({ title: locale === 'fa' ? 'دانلود و پخش غیرفعال است' : locale === "hi" ? "डाउनलोड और प्लेबैक बंद हैं" : 'Downloads and playback disabled', message: restrictionMessage(locale), tone: 'warning', duration: 10000 });
      return;
    }
    const profile = readPartyProfile();
    const initial = media
      ? suggestionFromPreset({ itemId: media.itemId, title: media.title, posterUrl: media.posterUrl, type: media.artistName ?? (media.mediaKind === "audio" ? "Music track" : "") })
      : preset
        ? suggestionFromPreset(preset)
        : null;
    setSavedProfile(profile);
    setEditingProfile(!profile);
    setName(profile?.name ?? "");
    setAvatarUrl(profile?.avatarUrl ?? "");
    setSelected(initial);
    setResolvedMedia(media ?? null);
    setQuery("");
    setResults([]);
    setSearching(false);
    setError("");
    setInviteUrl("");
    setCopied(false);
    setVisibility("private");
    setOpen(true);
  }

  function closeLauncher() {
    socketRef.current?.disconnect();
    socketRef.current = null;
    setOpen(false);
  }

  function selectTitle(item: Suggestion) {
    setSelected(item);
    setResolvedMedia(null);
    setQuery("");
    setResults([]);
    setSearching(false);
    setError("");
  }

  function clearTitle() {
    setSelected(null);
    setResolvedMedia(null);
    setQuery("");
    setResults([]);
    setError("");
  }

  async function createRoom() {
    if (!selected) {
      setError(text.chooseError);
      return;
    }
    if ((!savedProfile || editingProfile) && !name.trim()) {
      setError(text.profileError);
      return;
    }

    setBusy(true);
    setError("");
    try {
      const identity = savedProfile && !editingProfile
        ? savedProfile
        : newPartyProfile(name, avatarUrl || null);
      savePartyProfile(identity);
      setSavedProfile(identity);

      let roomMedia = resolvedMedia;
      if (!roomMedia || roomMedia.itemId !== selected.imdbCode) {
        const response = await fetch(`/api/watch-party/${effectiveExperience === "listen" ? "music" : "title"}/${encodeURIComponent(selected.imdbCode)}`);
        if (!response.ok) throw new Error(text.mediaError);
        roomMedia = await response.json() as PartyMedia;
        setResolvedMedia(roomMedia);
      }

      const { io } = await import("socket.io-client");
      socketRef.current?.disconnect();
      const socket = io({ transports: ["websocket", "polling"], timeout: 12_000 });
      socketRef.current = socket;
      const result = await emitCreateRoom(socket, { profile: identity, media: roomMedia, visibility });
      if (!result.ok || !result.roomId || !result.inviteToken) {
        throw new Error(result.error ?? text.createError);
      }

      const roomUrl = publicPartyInvite(result.roomId, result.inviteToken);
      setInviteUrl(roomUrl);
      setCopied(false);
      window.requestAnimationFrame(() => builderRef.current?.scrollTo({ top: 0, behavior: "smooth" }));
    } catch (reason) {
      socketRef.current?.disconnect();
      socketRef.current = null;
      setError(reason instanceof Error ? reason.message : text.createError);
    } finally {
      setBusy(false);
    }
  }

  async function copyInvite() {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
    } catch {
      setError(text.createError);
    }
  }

  async function shareInvite() {
    if (!inviteUrl) return;
    if (navigator.share) {
      try {
        await navigator.share({ title: selected?.title ?? text.button, text: text.readyText, url: inviteUrl });
        return;
      } catch (reason) {
        if ((reason as { name?: string })?.name === "AbortError") return;
      }
    }
    await copyInvite();
  }

  const buttonText = label ?? text.button;
  const builderStep = inviteUrl ? 3 : selected ? 2 : 1;

  return (
    <>
      <button
        ref={triggerRef}
        className={`watch-together-launcher watch-together-${placement} ${effectiveExperience === "listen" ? "watch-together-listen" : ""}`}
        data-media-theme={effectiveExperience === "listen" ? "music" : "cinema"}
        type="button"
        onClick={openLauncher}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={placement === "dock" ? `${text.buttonHint} · ${text.button}` : undefined}
        title={placement === "dock" ? text.buttonHint : undefined}
      >
        <span className="watch-together-launcher-icon" aria-hidden="true">
          {placement === "dock" && effectiveExperience === "listen" ? <Headphones /> : <WatchTogetherMark />}
          {placement === "dock" && <span className="app-room-plus"><Plus /></span>}
        </span>
        <span className="watch-together-launcher-copy">
          <strong>{buttonText}</strong>
          {placement === "floating" && <small>{text.buttonHint}</small>}
        </span>
      </button>

      {open && <ResponsiveDialog open={open} onClose={closeLauncher} title={inviteUrl ? text.ready : text.title} theme={effectiveExperience === "listen" ? "music" : "cinema"} dir={locale === "fa" ? "rtl" : "ltr"} closeLabel={locale === "fa" ? "بستن ساخت اتاق" : locale === "hi" ? "रूम सेटअप बंद करें" : "Close room setup"}
        footer={!inviteUrl && selected ? <button type="button" disabled={busy} onClick={createRoom}><UsersRound size={18} /> {busy ? text.creating : text.create}</button> : undefined}>
          <section ref={builderRef} className={`watch-builder watch-builder-step-${builderStep}`} data-media-theme={effectiveExperience === "listen" ? "music" : "cinema"}>
            <div className="watch-builder-progress" aria-label={locale === "hi" ? "रूम बनाने के चरण" : "Room setup progress"}>
              {[
                { step: 1, label: text.titleStep },
                { step: 2, label: text.profileStep },
                { step: 3, label: text.inviteStep },
              ].map((item) => (
                <span
                  className={item.step <= builderStep ? "is-active" : ""}
                  aria-current={item.step === builderStep ? "step" : undefined}
                  key={item.step}
                >
                  <i>{item.step < builderStep ? <Check size={10} /> : item.step}</i>
                  <small>{item.label}</small>
                </span>
              ))}
            </div>

            {inviteUrl ? (
              <div className="watch-builder-success">
                <div className="watch-builder-success-icon"><Check size={28} /></div>
                <p>{text.readyText}</p>
                <div className="watch-builder-link">
                  <Link2 size={17} />
                  <input value={inviteUrl} readOnly aria-label={text.copyLink} />
                </div>
                <div className="watch-builder-actions watch-builder-success-actions">
                  <button type="button" className="play-glow" onClick={() => window.location.assign(localPartyInvite(inviteUrl))}>
                    <WatchTogetherMark /> {text.enter}
                  </button>
                  <button type="button" className="watch-share-button" onClick={shareInvite}>
                    <Share2 size={17} /> {text.share}
                  </button>
                  <button type="button" className="watch-copy-button" onClick={copyInvite}>
                    {copied ? <Check size={17} /> : <Copy size={17} />} {copied ? text.copied : text.copyLink}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <p className="watch-builder-intro">{text.description}</p>
                <div className="watch-builder-feature-list" aria-label="Room features">
                  <span><i />{text.sync}</span>
                  <span><i />{text.host}</span>
                  <span><i />{text.social}</span>
                </div>

                <div className="watch-builder-section watch-builder-title-section">
                  <div className="watch-builder-section-title">
                    <span>{selected ? text.selected : text.searchLabel}</span>
                    {selected && !media && <button type="button" onClick={clearTitle}>{text.change}</button>}
                  </div>
                  {selected ? (
                    <div className="watch-builder-selected">
                      {selected.posterUrl ? (
                        <img src={sizedImageUrl(selected.posterUrl, 180) ?? selected.posterUrl} alt="" />
                      ) : (
                        <span className="watch-builder-poster-fallback"><Radio size={21} /></span>
                      )}
                      <div>
                        <strong>{selected.title}</strong>
                        <small>{[selected.year, selected.type, selected.imdbRating ? `IMDb ${selected.imdbRating}` : null].filter(Boolean).join(" · ")}</small>
                      </div>
                      <Check size={18} />
                    </div>
                  ) : (
                    <div className="watch-builder-search">
                      <Search size={18} />
                      <input
                        value={query}
                        onChange={(event) => {
                          const value = event.target.value;
                          setQuery(value);
                          setSearching(value.trim().length >= 2);
                          setResults([]);
                          setError("");
                        }}
                        placeholder={text.searchPlaceholder}
                        autoComplete="off"
                      />
                      {searching && <span className="watch-builder-searching" />}
                      {results.length > 0 && (
                        <div className="watch-builder-results">
                          {results.map((item) => (
                            <button type="button" key={item.imdbCode} onClick={() => selectTitle(item)}>
                              {item.posterUrl ? <img src={sizedImageUrl(item.posterUrl, 100) ?? item.posterUrl} alt="" /> : <span />}
                              <span>
                                <strong>{item.title}</strong>
                                <small>{[item.year, item.type, item.imdbRating ? `IMDb ${item.imdbRating}` : null].filter(Boolean).join(" · ")}</small>
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="watch-builder-section watch-builder-profile-section">
                  <div className="watch-builder-section-title">
                    <span>{text.profile}</span>
                    {savedProfile && !editingProfile && <button type="button" onClick={() => setEditingProfile(true)}>{text.editProfile}</button>}
                  </div>
                  {savedProfile && !editingProfile ? (
                    <div className="watch-builder-profile">
                      {savedProfile.avatarUrl ? <img src={savedProfile.avatarUrl} alt="" /> : <span>{savedProfile.name.slice(0, 1)}</span>}
                      <strong>{savedProfile.name}</strong>
                      <Check size={17} />
                    </div>
                  ) : (
                    <div className="watch-builder-profile-fields">
                      <input className="search" value={name} onChange={(event) => setName(event.target.value)} placeholder={text.namePlaceholder} />
                      <input className="search" value={avatarUrl} onChange={(event) => setAvatarUrl(event.target.value)} placeholder={text.avatarPlaceholder} />
                    </div>
                  )}
                </div>

                <div className="watch-builder-section watch-builder-access watch-builder-access-section">
                  <div className="watch-builder-section-title"><span>{locale === "fa" ? "دسترسی به اتاق" : locale === "hi" ? "रूम में प्रवेश" : "Room access"}</span></div>
                  <div className="watch-builder-access-options" role="radiogroup" aria-label={locale === "fa" ? "نوع دسترسی اتاق" : locale === "hi" ? "रूम किसे दिखेगा" : "Room visibility"}>
                    <button className={visibility === "private" ? "is-active" : ""} type="button" role="radio" aria-checked={visibility === "private"} onClick={() => setVisibility("private")}><LockKeyhole size={16} /><span><strong>{locale === "fa" ? "خصوصی" : locale === "hi" ? "निजी" : "Private"}</strong><small>{locale === "fa" ? "فقط کسانی که لینک دعوت دارند وارد می‌شوند." : locale === "hi" ? "सिर्फ़ निमंत्रण लिंक वाले लोग शामिल हो सकते हैं।" : "Only people with the invite link can enter."}</small></span></button>
                    <button className={visibility === "public" ? "is-active" : ""} type="button" role="radio" aria-checked={visibility === "public"} onClick={() => setVisibility("public")}><Globe2 size={16} /><span><strong>{effectiveExperience === "listen" ? (locale === "fa" ? "اتاق شنیدن عمومی" : locale === "hi" ? "सार्वजनिक संगीत रूम" : "Public listening room") : (locale === "fa" ? "اتاق تماشای عمومی" : locale === "hi" ? "सार्वजनिक वॉच रूम" : "Public watch room")}</strong><small>{locale === "fa" ? "در فهرست اتاق‌های زنده نمایش داده می‌شود و هرکس می‌تواند وارد شود." : locale === "hi" ? "यह रूम लाइव सूची में दिखेगा और कोई भी शामिल हो सकेगा।" : "Shows in the live directory so anyone can join."}</small></span></button>
                  </div>
                </div>

                {error && <p className="watch-builder-error">{error}</p>}
              </>
            )}
          </section>
      </ResponsiveDialog>}
    </>
  );
}

function suggestionFromPreset(preset: WatchTogetherPreset & { type?: string }): Suggestion {
  return {
    title: preset.title,
    imdbCode: preset.itemId,
    year: null,
    type: preset.type ?? "",
    posterUrl: preset.posterUrl ?? null,
    imdbRating: null,
  };
}

function emitCreateRoom(socket: Socket, payload: { profile: PartyProfile; media: PartyMedia; visibility: PartyRoomVisibility }) {
  return new Promise<CreateRoomResult>((resolve, reject) => {
    let settled = false;
    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      socket.off("connect_error", onConnectError);
      callback();
    };
    const onConnectError = (reason: Error) => finish(() => reject(reason));
    const timer = window.setTimeout(() => finish(() => reject(new Error("Room creation timed out."))), 12_000);
    socket.once("connect_error", onConnectError);
    socket.emit("room:create", payload, (result: CreateRoomResult) => finish(() => resolve(result)));
  });
}
