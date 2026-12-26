import { searchText, spellingDistance } from "./typo-search";

// A shared dimension represents a concept in either language. Match complete
// phrases before individual words, e.g. "time machine" and "سفر در زمان".
const plots = [
  ["Time travel", "سفر در زمان", "time machine|time traveler|time traveller|time traveling|time travelling|travels back in time|travel back in time|travel through time|back in time|into the past|ماشین زمان|سفر به گذشته|سفر به آینده|به گذشته سفر|به آینده سفر|برمیگرده به گذشته|بر می گرده به گذشته|برمی گرده به گذشته"],
  ["Time loop", "حلقه زمان", "time loop|same day over and over|repeating the same day|تکرار یک روز|حلقه زمانی"],
  ["Dreams", "رویا", "dream|dreaming|dreamer|subconscious|asleep|خواب|خوابای|خوابهای|رویاهای|رویاها|رویاهاشون|خوابشون|ناخودآگاه"],
  ["Theft", "سرقت", "thief|thieves|steal|steals|stealing|stolen|heist|robbery|burglar|burglars|دزد|دزدها|دزدا|دزدی|دزدیدن|دزده|سارق|دزدد|دزدند|دزدن|میدزده|میدزدن|میدزدد|میدزدند"],
  ["Secrets", "اسرار", "secret|راز|رازها|رازهای|اسرارشون"],
  ["Mind", "ذهن", "minds|ذهنش|ذهنشون"],
  ["Hacking", "هک", "hacker|hackers|هکر|هکرها"],
  ["Computers", "کامپیوتر", "computer|رایانه|کامپیوتری"],
  ["Simulation", "شبیه‌سازی", "simulated|virtual reality|شبیهسازی|شبیه سازیه|شبیه سازی شده|واقعیت مجازی|دنیای مجازی|دنیای ساختگی"],
  ["Artificial intelligence", "هوش مصنوعی", "ai|a i"],
  ["Prison", "زندان", "jail|inmate|inmates|prisoner|prisoners|زندانی|زندانیا|زندانیان|حبس"],
  ["Escape", "فرار", "escapes|escaping|break out|breaks out|فراری"],
  ["Bank", "بانک", "banker|bankers|بانکدار|بانکداری"],
  ["Astronauts", "فضانورد", "astronaut|فضانوردان|فضانوردا"],
  ["Space", "فضا", "spaceship|spacecraft|interstellar|wormhole|wormholes|فضایی|سفینه|کهکشان|کرم چاله|کرمچاله"],
  ["Earth", "زمین", "planet earth|کره زمین|کره ی زمین"],
  ["Aliens", "آدم فضایی", "alien|extraterrestrial|extraterrestrials|آدم فضایی ها|موجودات فضایی|فرازمینی"],
  ["Robots", "ربات", "robot|android|ربات‌ها|روبات"],
  ["Future", "آینده", "futuristic"],
  ["Apocalypse", "آخرالزمان", "apocalyptic|post apocalyptic|آخرالزمانی|آخر دنیا|پایان دنیا"],
  ["Sharks", "کوسه", "shark|کوسه‌ها"],
  ["Ocean", "اقیانوس", "sea|دریا"],
  ["Ship", "کشتی", "aboard|shipwreck|cruise liner|ships"],
  ["Island", "جزیره", "islands"],
  ["Dinosaurs", "دایناسور", "dinosaur|دایناسورها|دایناسورهای|دایناسورهاش"],
  ["Park", "پارک", "theme park"],
  ["Magic", "جادو", "magical|wizard|wizards|wizardry|witchcraft|witch|sorcery|magician|جادویی|جادوگر|جادوگری|جادوگران|سحر و جادو"],
  ["School", "مدرسه", "schools|academy|boarding school|دبیرستان|مدرسه‌ای|مدرسه ی"],
  ["Boy", "پسر", "boys|little boy|پسرک|پسری|پسره|پسربچه|پسر بچه|پسربچه ای|پسر بچه ای"],
  ["Girl", "دختر", "girls|little girl|دختری|دختره|دخترک|دختر بچه|دختربچه"],
  ["Orphan", "یتیم", "orphaned|orphans|بی سرپرست"],
  ["Teacher", "معلم", "teachers|دبیر|استاد|معلمی"],
  ["Chemistry", "شیمی", "chemist|شیمیدان"],
  ["Drugs", "مواد مخدر", "drug dealer|drug trafficking|meth|methamphetamine|narcotics|مواد|شیشه"],
  ["Cancer", "سرطان", "سرطانی"],
  ["Christmas", "کریسمس", "christmastime|christmas eve|xmas|santa claus|کریسمسی|شب کریسمس|بابانوئل|بابا نوئل"],
  ["Snow", "برف", "snowy|snowstorm|برفی"],
  ["Home", "خانه", "house|خونه|خونشون|خونست"],
  ["Alone", "تنهایی", "lonely|تنها|تنهاست"],
  ["Friends", "دوستان", "friend|friendship|دوستاش|دوستا|رفیق|دوستانش"],
  ["Games", "بازی", "game|players|بازیهای|بازیا|بازی‌ها"],
  ["Competition", "مسابقه", "compete|contest|رقابت"],
  ["Deadly", "مرگبار", "lethal|مرگ آور|مرگبارند"],
  ["Murder", "قتل", "murderer|murdered|murders|homicide|killer|قاتل|کشته"],
  ["Investigation", "تحقیق", "investigator|detective|detectives|investigates|investigating|کارآگاه|کاراگاه|مامور تحقیق"],
  ["Disappearance", "ناپدید شدن", "missing|disappears|vanishes|disappeared|گم|گمشده|ناپدید|مفقود"],
  ["Revenge", "انتقام", "vengeance|avenge"],
  ["Mafia", "مافیا", "mob|gangster|organized crime|مافیایی|تبهکاران"],
  ["Survival", "بقا", "survive|surviving|زنده ماندن|زنده موندن"],
  ["Zombies", "زامبی", "zombie|undead|زامبی‌ها"],
  ["Dragons", "اژدها", "dragon|اژدهای|اژدهایان"],
  ["Ghosts", "ارواح", "ghost|haunted|روح|تسخیر شده"],
  ["Superheroes", "ابرقهرمان", "superhero|superpowers|ابر قهرمان|قدرت خارق العاده"],
  ["Road trip", "سفر جاده‌ای", "roadtrip|سفر جاده ای"],
  ["Love", "عشق", "in love|falls in love|lovers|عاشق|عشقی"],
] as const;

const aliases = new Map<string, string>();
export const plotLabels = new Map<string, string>();
for (const [en, fa, variants] of plots) {
  plotLabels.set(en, fa);
  for (const value of [en, fa, ...variants.split("|")]) aliases.set(searchText(value), en);
}
// searchText strips all punctuation, so aliases consist of words and spaces.
const phrases = new RegExp("(?:^| )(" + [...aliases.keys()].sort((a, b) => b.length - a.length).join("|") + ")(?= |$)", "g");
export function extractPlot(text: string) {
  const features = new Set<string>();
  const rest = text.replace(phrases, (_, word) => {
    features.add(aliases.get(word)!);
    return " ";
  });
  return { features: [...features], rest };
}

// Only attempt one edit on a longer word after another scene clue was
// established. Never fuzzy-match names, short words or ambiguous concepts.
export function correctedPlotWord(word: string) {
  if (word.length < 6 || word.length > 18) return;
  let candidate: string | undefined;
  for (const [alias, feature] of aliases) {
    if (alias[0] !== word[0] || alias.at(-1) !== word.at(-1) || alias.includes(" ")) continue;
    if (spellingDistance(word, alias, 1) !== 1) continue;
    if (candidate && candidate !== feature) return;
    candidate = feature;
  }
  return candidate;
}

export type Similarity = { cosine: number; evidence: string[] };

// Sparse, binary TF-IDF vectors stored by dimension. A query touches only
// postings for the requested concepts. Norms include the *whole* document,
// so a focused description beats incidental overlap in a long list of topics.
export class DiscoveryVectors {
  private readonly postings = new Map<string, number[]>();
  private readonly squaredIdf = new Map<string, number>();
  private norms = new Float32Array();

  add(position: number, features: Iterable<string>) {
    for (const feature of features) {
      const positions = this.postings.get(feature) ?? [];
      if (positions.at(-1) !== position) positions.push(position);
      this.postings.set(feature, positions);
    }
  }

  finish(size: number) {
    this.norms = new Float32Array(size);
    for (const [feature, positions] of this.postings) {
      const squared = (1 + Math.log((1 + size) / (1 + positions.length))) ** 2;
      this.squaredIdf.set(feature, squared);
      for (const position of positions) this.norms[position] += squared;
    }
    for (let i = 0; i < size; i++) this.norms[i] = Math.sqrt(this.norms[i]);
  }

  nearest(features: string[]) {
    const hits = new Map<number, Similarity>();
    let squaredNorm = 0;
    for (const feature of new Set(features)) {
      const weight = this.squaredIdf.get(feature) ?? (1 + Math.log(1 + this.norms.length)) ** 2;
      squaredNorm += weight;
      for (const position of this.postings.get(feature) ?? []) {
        const match = hits.get(position) ?? { cosine: 0, evidence: [] };
        match.cosine += weight;
        match.evidence.push(feature);
        hits.set(position, match);
      }
    }
    const norm = Math.sqrt(squaredNorm);
    for (const [position, match] of hits) match.cosine /= norm * this.norms[position];
    return hits;
  }
}
