import { absoluteUrl, SITE_URL } from "@/lib/seo";
import { PRIMARY_SECTIONS } from './site-navigation';
import type { Locale } from './i18n';

export type LandingFaq = {
  question: string;
  answer: string;
};

export type LandingSeoContent = {
  id: string;
  locale?: Locale;
  title: string;
  metaTitle: string;
  description: string;
  eyebrow: string;
  heading: string;
  intro: string;
  keywords: string[];
  links: { href: string; label: string }[];
  faqs: LandingFaq[];
  about: string[];
};

export const FILM_LANDING_SEO: LandingSeoContent = {
  id: "film-faq",
  title: "سرونما | موتور جستجوی فیلم، سریال و موسیقی",
  metaTitle: "سرونما | موتور جستجوی فیلم، سریال و موسیقی",
  description: "سرونما، موتور جستجوی فیلم، سریال و موسیقی؛ آثار را با نام فارسی و اصلی، ژانر، سال و امتیاز IMDb پیدا کنید و منابع، کیفیت‌ها و لینک‌های پخش و دانلود را ببینید.",
  eyebrow: "موتور جستجوی فیلم، سریال و موسیقی",
  heading: "فیلم و سریال را سریع‌تر پیدا کنید",
  intro: "سرونما موتور جستجوی فیلم، سریال و موسیقی است. نام فارسی یا اصلی اثر را جستجو کنید، با ژانر، سال و امتیاز IMDb انتخاب‌ها را محدود کنید و کیفیت‌ها و لینک‌های ناشران را کنار هم ببینید. اطلاعات بازیگران، تریلر و زیرنویس به انتخاب شما کمک می‌کنند؛ پخش آنلاین و تماشای هم‌زمان هم برای منابع موجود در دسترس است.",
  keywords: [
    "موتور جستجوی فیلم", "موتور جستجوی سریال", "موتور جستجوی موسیقی",
    "دانلود فیلم",
    "دانلود سریال",
    "فیلم جدید",
    "سریال جدید",
    "قسمت جدید سریال",
    "پخش آنلاین فیلم",
    "تماشای هم‌زمان فیلم",
    "تماشای سریال با دوستان",
    "زیرنویس فیلم و سریال",
    "تریلر فیلم",
    "اطلاعات IMDb",
  ],
  links: [
    { href: "/browse?section=recent-films", label: "فیلم‌های جدید" },
    { href: "/browse?section=best-series", label: "سریال‌های برتر" },
    { href: "/browse?section=top-imdb", label: "برترین‌های IMDb" },
    { href: "/updates", label: "قسمت‌ها و انتشارهای تازه" },
    { href: "/mag/watch-together-guide", label: "راهنمای تماشای هم‌زمان" },
  ],
  faqs: [
    {
      question: "چطور فیلم و سریال جدید پیدا کنم؟",
      answer: "نام فارسی یا انگلیسی عنوان، ژانر، امتیاز IMDb و سال ساخت را جستجو کنید. صفحه هر عنوان اطلاعات، کیفیت‌ها و لینک‌های ثبت‌شده را یکجا نشان می‌دهد.",
    },
    {
      question: "آیا می‌توانم فیلم را هم‌زمان با دوستان ببینم؟",
      answer: "بله. با گزینه تماشای هم‌زمان یک اتاق خصوصی یا عمومی بسازید، لینک دعوت را بفرستید و پخش را هماهنگ همراه با گفت‌وگو و واکنش ادامه دهید.",
    },
    {
      question: "آیا زیرنویس فیلم و سریال در دسترس است؟",
      answer: "در صفحه پخش، زیرنویس‌های موجود را انتخاب کنید یا فایل زیرنویس خودتان را به پلیر اضافه کنید.",
    },
    { question: "اسم فیلم را فراموش کرده‌ام، چطور پیدایش کنم؟", answer: "در جستجوی سرونما داستان، بازیگر، زمان، مکان یا صحنه‌ای را که به یاد دارید بنویسید. جستجوی معنایی آثار مشابه را از فهرست فیلم و سریال پیشنهاد می‌کند." },
    { question: "چطور فیلم یا سریال رایگان برای تماشا یا دانلود پیدا کنم؟", answer: "جستجوی سرونما رایگان است. صفحهٔ هر اثر منابع ثبت‌شده، کیفیت و وضعیت پخش را نشان می‌دهد. دسترسی، هزینه و شرایط دانلود به منبع و خود اثر بستگی دارد." },
    { question: "اگر فیلم یا آهنگ مورد نظرم پیدا نشد چه کار کنم؟", answer: "از فرم درخواست اثر استفاده کنید و در صورت امکان نام هنرمند، سال انتشار یا نشانی منبع را وارد کنید." },
  ],
  about: ["Movies", "TV series", "Online video"],
};

const filmContent: Record<Locale, LandingSeoContent> = {
  fa: FILM_LANDING_SEO,
  hi: {
    id: "film-faq", locale: "hi", title: "SarvNema · फ़िल्में, सीरीज़ और संगीत",
    metaTitle: "SarvNema | फ़िल्म, सीरीज़ और संगीत सर्च इंजन",
    description: "नई भारतीय फ़िल्में, ज़्यादा रेटिंग वाली फ़िल्में और गाने खोजें। साल, शैली या देश चुनें और उपलब्ध वीडियो और संगीत के स्रोत देखें।",
    eyebrow: "फ़िल्में, सीरीज़ और संगीत", heading: "आज क्या देखना या सुनना चाहेंगे?",
    intro: "किसी फ़िल्म का नाम, याद रह गया कोई सीन या अपने पसंदीदा गायक का नाम लिखें। नतीजों में साल, भाषा और उपलब्ध स्रोत देखकर अपनी पसंद चुनें।",
    keywords: ["भारतीय सिनेमा", "हिंदी फ़िल्में", "भारतीय संगीत", "नई सीरीज़"],
    links: [
      { href: "/browse?country=India&type=movie&section=recent-films", label: "नई भारतीय फ़िल्में" },
      { href: "/browse?country=India&type=movie&section=best-movies", label: "बेहतरीन भारतीय फ़िल्में" },
      { href: "/music", label: "संगीत" }, { href: "/request", label: "फ़रमाइश" },
    ],
    faqs: [
      { question: "क्या सभी फ़िल्में हिंदी में हैं?", answer: "हर फ़िल्म की मूल भाषा अलग हो सकती है। चलाने से पहले ऑडियो और सबटाइटल के विकल्प देखें।" },
      { question: "मनपसंद गाना या फ़िल्म नहीं मिली?", answer: "फ़रमाइश में नाम लिखें। अगर कोई लिंक या वेबसाइट याद हो तो वह भी जोड़ें।" },
      { question: "फ़िल्म का नाम भूल गए हैं?", answer: "कहानी, कलाकार, जगह, समय या याद रह गया दृश्य लिखें। मिलती-जुलती फ़िल्मों और सीरीज़ के नतीजे देखें।" },
      { question: "क्या फ़िल्में मुफ़्त डाउनलोड कर सकते हैं?", answer: "SarvNema पर खोज मुफ़्त है। उपलब्ध स्रोत, गुणवत्ता और पहुँच की जानकारी हर शीर्षक पर देखें। डाउनलोड या देख पाने की शर्तें स्रोत पर निर्भर हैं।" },
    ],
    about: ["Indian cinema", "TV series", "Music"],
  },
  en: {
    id: "film-faq", locale: "en", title: "SarvNema · Films, series and music",
    metaTitle: "SarvNema | Film, TV series & music search engine",
    description: "Explore international cinema, new series and music. Search by title or description, compare playback sources and find available subtitles.",
    eyebrow: "Films, series and music", heading: "What would you like to watch or hear?",
    intro: "Try a title, a scene you remember or an artist’s name. Browse by country, year or genre, then check the available sources and audio languages.",
    keywords: ["world cinema", "movie search", "series", "music discovery"],
    links: [
      { href: "/browse?type=movie&section=best-movies", label: "Top films" },
      { href: "/browse?section=best-series", label: "Series" },
      { href: "/music", label: "Music" }, { href: "/request", label: "Request a title" },
    ],
    faqs: [
      { question: "How can I find a film if I forgot its name?", answer: "Describe the plot, a scene, the setting, a cast member, country or approximate release year. SarvNema compares your clues with its film and series catalogue." },
      { question: "Can I request a missing title?", answer: "Choose Request a title and enter the film, series or song. A link to a possible source can help us find it." },
      { question: "Where can I search for free movie downloads?", answer: "SarvNema is free to search. Each title lists known sources, formats and available viewing options. Download access and any charges depend on the source and the work." },
      { question: "How do I look up Indian or Iranian films?", answer: "Browse the Indian or Iranian cinema collections, choose a year or genre, or enter a title in the search box." },
      { question: "Can I search for singers and albums?", answer: "Yes. Search by artist, track or album name. Artist and collection pages show related tracks and playback options when available." },
    ],
    about: ["World cinema", "TV series", "Music"],
  },
};

export function filmLandingContent(locale: Locale) { return filmContent[locale]; }

export const MUSIC_LANDING_SEO: LandingSeoContent = {
  id: "music-faq",
  title: "موسیقی سرونما | موتور جستجوی آهنگ، خواننده و پلی‌لیست",
  metaTitle: "موتور جستجوی موسیقی؛ آهنگ، خواننده و پلی‌لیست",
  description: "موتور جستجوی موسیقی سرونما؛ آهنگ، آلبوم، خواننده و موزیک‌ویدیو را پیدا کنید، منابع دانلود را ببینید و با پلی‌لیست‌ها و شنیدن هم‌زمان همراه شوید.",
  eyebrow: "موتور جستجوی موسیقی سرونما",
  heading: "آهنگ و خوانندهٔ موردنظرتان را پیدا کنید",
  intro: "از موسیقی جدید و موزیک‌ویدیو تا آرشیو قدیمی فارسی، صفحهٔ هر اثر اطلاعات خواننده، آلبوم، متن آهنگ و گزینه‌های پخش یا افزودن به پلی‌لیست را در دسترس می‌گذارد.",
  keywords: [
    "دانلود آهنگ",
    "آهنگ جدید",
    "موزیک جدید",
    "پخش آنلاین موسیقی",
    "متن آهنگ",
    "موزیک ویدیو",
    "دانلود موزیک ویدیو",
    "موسیقی قدیمی فارسی",
    "آهنگ خوانندگان ایرانی",
    "پلی لیست موسیقی",
    "شنیدن هم‌زمان موسیقی",
  ],
  links: [
    { href: "/music?kind=track", label: "آهنگ‌های جدید" },
    { href: "/music?kind=video", label: "موزیک‌ویدیوها" },
    { href: "/music/artists", label: "صفحه خوانندگان" },
    { href: "/music/playlists", label: "پلی‌لیست‌ها" },
    { href: "/mag/listen-together-guide", label: "راهنمای شنیدن هم‌زمان" },
  ],
  faqs: [
    {
      question: "چطور آهنگ جدید یا خواننده موردنظر را پیدا کنم؟",
      answer: "نام آهنگ یا خواننده را جستجو کنید یا از صفحه هنرمندان، موسیقی جدید، موزیک‌ویدیو و آرشیو موسیقی قدیمی فارسی استفاده کنید.",
    },
    {
      question: "آیا متن آهنگ هم نمایش داده می‌شود؟",
      answer: "برای آثار دارای متن، بخش متن آهنگ هنگام پخش در دسترس است و نسخه‌های هم‌زمان‌شده نیز با پیشرفت پخش حرکت می‌کنند.",
    },
    {
      question: "چطور موسیقی را با دوستان گوش کنم؟",
      answer: "از گزینه شنیدن هم‌زمان یک اتاق بسازید، آهنگ یا پلی‌لیست را انتخاب کنید و دوستانتان را با لینک دعوت وارد اتاق کنید.",
    },
  ],
  about: ["Music", "Musicians", "Albums"],
};

export function siteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${SITE_URL}/#organization`,
        name: "سرونما",
        alternateName: ['SarvNema', 'سرو‌نما'],
        url: SITE_URL,
        logo: absoluteUrl("/brand/sarvnema-mark.svg"),
        areaServed: ["Iran","India"],
        availableLanguage: ["fa", "en", "hi"],
      },
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        url: SITE_URL,
        name: "سرونما",
        alternateName: ['SarvNema', 'سرو‌نما'],
        inLanguage: ["fa-IR", "en", "hi-IN"],
        description: "سرونما، موتور جستجوی فیلم، سریال و موسیقی؛ جستجوی آثار و پیدا کردن منابع پخش و دانلود.",
        publisher: { "@id": `${SITE_URL}/#organization` },
        potentialAction: {
          "@type": "SearchAction",
          target: `${absoluteUrl("/discover")}?q={search_term_string}`,
          "query-input": "required name=search_term_string",
        },
      },
      { '@type': 'SiteNavigationElement', '@id': absoluteUrl('/#navigation'),
        name: PRIMARY_SECTIONS.map(item => item.label), url: PRIMARY_SECTIONS.map(item => absoluteUrl(item.href)),
        isPartOf: { '@id': absoluteUrl('/#website') } },
    ],
  };
}

export function landingJsonLd(content: LandingSeoContent, pathname: string) {
  const url = absoluteUrl(pathname);
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${url}#webpage`,
        url,
        name: content.title,
        description: content.description,
        inLanguage: content.locale === "hi" ? "hi-IN" : content.locale === "en" ? "en" : "fa-IR",
        isPartOf: { "@id": `${SITE_URL}/#website` },
        // These are topics, not actual media items with rich-result fields.
        about: content.about.map((name) => ({ "@type": "Thing", name })),
      },
      {
        "@type": "FAQPage",
        mainEntity: content.faqs.map((faq) => ({
          "@type": "Question",
          name: faq.question,
          acceptedAnswer: { "@type": "Answer", text: faq.answer },
        })),
      },
    ],
  };
}
