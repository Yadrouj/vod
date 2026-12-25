// Editorial selection, in listening order. Chart entries were present in
// Apple Music India's Top Songs feed on the date below. No live chart fetch,
// previews, media URLs or player embeds are needed to render the shelf.
export const indiaChart = {
  date: "2026-12-25",
  source: "https://rss.marketingtools.apple.com/api/v2/in/music/most-played/50/songs.json",
} as const;

type Track = {
  title: string;
  artist: string;
  kind: "chart" | "classic";
  href: `/music/${string}?play=1` | `https://music.apple.com/in/${string}`;
};

export const indianMusic: readonly Track[] = [
  {
    title: "Ashke", artist: "Karan Aujla & MXRCI", kind: "chart",
    href: "https://music.apple.com/in/album/ashke/6814002539?i=6814002647",
  },
  {
    title: "Jai Ho", artist: "A.R. Rahman · Sukhvinder Singh, Tanvi Shah, Mahalaxmi Iyer & Vijay Prakash", kind: "classic",
    href: "/music/worldofmusic-69835?play=1",
  },
  {
    title: "Dilruba Dilnasheen", artist: "Rito Riba & Siddhant Kaushal", kind: "chart",
    href: "https://music.apple.com/in/album/dilruba-dilnasheen/6819312748?i=6819312875",
  },
  {
    title: "Chaiyya Chaiyya", artist: "Sukhwinder Singh & Sapna Awasthi", kind: "classic",
    href: "https://music.apple.com/in/song/1127827617",
  },
  {
    title: "Tu Mil Jaaye", artist: "Sachin-Jigar, Arijit Singh, Ed Sheeran, Madhubanti Bagchi & Kumaar", kind: "chart",
    href: "https://music.apple.com/in/album/tu-mil-jaaye-from-king/6829145292?i=6829145293",
  },
  {
    title: "Ringa Ringa", artist: "A.R. Rahman · Alka Yagnik & Ila Arun", kind: "classic",
    href: "/music/worldofmusic-69828?play=1",
  },
  {
    title: "Veezha Veera", artist: "Sai Abhyankkar, Tippu & Arun Srinivasan", kind: "chart",
    href: "https://music.apple.com/in/album/veezha-veera-from-om-chapter-1-udhiram-the-blood-wood-tamil/6824473544?i=6824473553",
  },
  {
    title: "Tujhe Dekha To", artist: "Lata Mangeshkar & Kumar Sanu", kind: "classic",
    href: "https://music.apple.com/in/song/1610795469",
  },
  {
    title: "Arz Kiya Hai", artist: "Anuv Jain · Coke Studio Bharat", kind: "chart",
    href: "https://music.apple.com/in/album/arz-kiya-hai-coke-studio-bharat/1831237583?i=1831237608",
  },
  {
    title: "Tum Hi Ho", artist: "Mithoon & Arijit Singh", kind: "classic",
    href: "https://music.apple.com/in/song/1073359419",
  },
  {
    title: "Khuda Jaane", artist: "Vishal & Shekhar, KK & Shilpa Rao", kind: "chart",
    href: "https://music.apple.com/in/album/khuda-jaane/673521054?i=673521359",
  },
  {
    title: "Aaj Ki Raat", artist: "Sonu Nigam, Mahalaxmi Iyer & Alisha Chinai", kind: "classic",
    href: "/music/worldofmusic-69831?play=1",
  },
  {
    title: "Pal Pal Dil Ke Paas", artist: "Kishore Kumar", kind: "classic",
    href: "https://music.apple.com/in/song/1444017326",
  },
];
