// SarvNema editions, not copies of an external playlist or chart rankings.
// The publisher links are listening references; the artist lineups, titles and
// sequencing are ours. Slugs deliberately identify artists, not title keywords.
export const editionDate = '2026-12-04';
export const references = {
  old: ['FarsiChart · قدیمی‌های ایرانی', 'https://farsichart.com/playlists/persian-oldies'],
  soft: ['FarsiChart · آرام و ملایم', 'https://farsichart.com/playlists/chill-persian-songs'],
  chart: ['FarsiChart · پلی‌لیست‌های فارسی', 'https://farsichart.com/fa/playlists'],
  indie: ['گوشیار · آلترناتیو ایرانی', 'https://play.radiojavan.com/playlist/mp3/59422fb43d7e'],
  art: ['Apple Music · دستگاه', 'https://music.apple.com/us/playlist/dastgah/pl.beb056ab8c1e4ab9a903949ccee5b5a3'],
};
// id | title | section | listening note | reference | exact archive artist slugs
const rows = `
window|کنار پنجره|خاطره|از مکث‌های معین تا کشش صدای هایده؛ یک رفت‌وبرگشت میان دو نسل بالاد.|old|معین هایده حمیرا سیاوش-قمیشی
neon|نئون‌های لس‌آنجلس|خاطره|ضرب را به شهرام و اندی بسپار و با صدای شهره برگرد.|old|اندی شهرام-شب-پره شهره اندی-و-کوروس
velvet|چهار صدا، یک مخمل|خاطره|هایده و مهستی را کنار دو رنگ متفاوت از پاپ زنان بشنو.|old|هایده مهستی گوگوش حمیرا
letters|نامه‌های نرسیده|خاطره|ترانه‌گویی داریوش در گفت‌وگو با حبیب و سیاوش قمیشی.|old|داریوش حبیب سیاوش-قمیشی
vinyl|روی دیگر صفحه|خاطره|از ویگن تا عارف؛ جمله‌بندی‌های کوتاه و ملودی‌های ماندگار.|old|ویگن عارف ستار سوسن
balcony|چراغ بالکن|خاطره|پاپ مجلسی ستار در کنار آوازهای بلند معین و امید.|old|ستار معین امید عارف
women|زنان پشت میکروفن|خاطره|مسیر را سوسن شروع می‌کند؛ شهره و مهستی رنگ آن را عوض می‌کنند.|old|سوسن شهره مهستی حمیرا
wide|صدای پردهٔ عریض|خاطره|اجرای پرقدرت ابی و داریوش را در کنار ظرافت‌های گوگوش بشنو.|old|ابی داریوش گوگوش
strings|سیم‌های خاطره|خاطره|از گیتار ویگن به روایت‌های حبیب و ملودی‌های سیاوش.|old|ویگن حبیب سیاوش-قمیشی
guest|مهمان‌های جمعه|خاطره|یک میز چندنسلی با عارف، اندی، گوگوش و شهرام.|old|عارف اندی گوگوش شهرام-شب-پره
bridge|از پل تا خانه|مسیر|ملودی‌های همخوانی‌پذیر یگانه، یراحی و پاشایی برای راه برگشت.|chart|mohsen-yeganeh mehdi-yarrahi morteza-pashaei
coast|پیچ ساحلی|مسیر|ریتم جنوب با صدای امید جهان و امید حاجیلی به پاپ شهری می‌رسد.|chart|omid-jahan omid-hajili sina-derakhshande behnam-bani
asphalt|آسفالت خیس|مسیر|رضا یزدانی، فرزین و چاوشی؛ سه جنس صدای خش‌دار در یک مسیر.|indie|reza-yazdani farzad-farzin mohsen-chavoshi
metro|ایستگاه آخر|مسیر|سینتی‌پاپ سیروان و زانیار، در کنار تنظیم‌های گروه پازل.|indie|sirvan-khosravi xaniar-khosravi puzzle-band
detour|جادهٔ فرعی|مسیر|از تمبربندی چارتار تا آواز عرفان طهماسبی و قطعه‌های رستاک.|indie|chaartaar rastaak erfan-tahmasbi arman-garshasbi
headlights|نور چراغ جلو|مسیر|پاپ شبانه با اشوان، علی یاسینی و قطعه‌های حامیم.|soft|ashvan ali-yasini haamim
openroad|با شیشهٔ پایین|مسیر|تغییر ضرب میان گروه ماکان، هوروش و ایوان بند.|chart|macan-band hoorosh-band evan-band
tunnel|آخر تونل|مسیر|شروع در صدای پایین بابک و باز شدن ملودی در آثار رضا صادقی و فریدون.|soft|babak-jahanbakhsh reza-sadeghi fereydoun-asraei
sunrise|طلوع در آینه|مسیر|سه روایت ملودیک از گرشا، راغب و امیرعباس گلاب.|chart|garsha-rezaei ragheb amir-abbas-golab
compass|قطب‌نمای پاپ|مسیر|چهار ایستگاه از پاپ رادیویی؛ از میثم ابراهیمی تا یوسف زمانی.|chart|meysam-ebrahimi yousef-zamani saman-jalili mehdi-ahmadvand
duet|دو فنجان، دو صدا|دونفره|بابک جهانبخش مقابل احسان خواجه‌امیری؛ دو برداشت از بالاد پاپ.|soft|babak-jahanbakhsh ehsan-khajeh-amiri
promise|قولی که ماند|دونفره|محسن یگانه و شریان ملودیک پاپ عاشقانه، با یاران هم‌نسلش.|soft|mohsen-yeganeh mohammad-alizadeh ali-lohrasbi
whisper|نزدیک‌تر بخوان|دونفره|از نجواهای کسری زاهدی و آرون افشار به تحریرهای حمید هیراد.|soft|kasra-zahedi aron-afshar hamid-hiraad
distance|فاصلهٔ دو شهر|دونفره|علی عبدالمالکی، مجید خراطها و سامان جلیلی؛ سه روایت از فاصله.|soft|ali-abdolmaleki majid-kharatha saman-jalili
teacups|چای دونفره|دونفره|صدای روشن حجت اشرف‌زاده کنار اجرای حامد همایون و سینا شعبانخانی.|soft|hojat-ashrafzadeh hamed-homayoun sina-shabankhani
postcard|پشت کارت‌پستال|دونفره|بالادهای پاپ از فریدون آسرایی تا امین رستمی و مازیار فلاحی.|soft|fereydoun-asraei amin-rostami mazyar-fallahi
heartbeat|ضربان نزدیک|دونفره|رضا بهرام و علی زندوکیلی؛ شیوه‌های متفاوت آوردن تحریر به پاپ.|soft|reza-bahram ali-zand-vakili
missing|جایت اینجاست|دونفره|از پاشایی و شهاب مظفری تا روزبه بمانی؛ وقتی روایت جلوتر از ضرب است.|soft|morteza-pashaei shahab-mozaffari roozbeh-bemani
bluehour|ساعت آبی|دونفره|آواز آرام نوان، بابک مافی و سیامک عباسی برای انتهای عصر.|soft|novan babak-mafi siamak-abbasi
sideb|نوار دونفره، روی ب|دونفره|آثار مهستی و معین کنار صدای ستار؛ یک نامهٔ صوتی قدیمی.|old|مهستی معین ستار
crew|جمع خودمانی|مهمانی|تعلل نکن؛ با ریتم قطعه‌های بهنام بانی، سینا درخشنده و حامد همایون شروع کن.|chart|behnam-bani sina-derakhshande hamed-homayoun
weekend|کلید آخر هفته|مهمانی|پازل، ماکان و امو بند؛ پاپ گروهی با ترجیع‌بندهای پررنگ.|chart|puzzle-band macan-band emo-band
dancefloor|وسط حیاط|مهمانی|از اجرای امید جهان تا شهرام شب‌پره و اندی؛ مهمانیِ دو نسل.|chart|omid-jahan شهرام-شب-پره اندی
chorus|همه با هم|مهمانی|آثار علیرضا طلیسچی، محسن ابراهیم‌زاده و فرزاد فرزین برای همخوانی.|chart|alireza-talischi mohsen-ebrahimzadeh farzad-farzin
mirrorball|نور گردان|مهمانی|ریتم و تنظیم الکترونیک را بین سیروان، سهراب پاکزاد و آصف آریا دنبال کن.|chart|sirvan-khosravi sohrab-pakzad asef-aria
invitation|کارت دعوت|مهمانی|حمید عسکری، مهدی مقدم و عماد طالب‌زاده؛ پاپی برای جمع دوستان.|chart|hamid-askari mehdi-moghaddam emad-talebzadeh
freshair|هوای تازه|مهمانی|مجید رضوی، دانوش و مهراد جم؛ سه رنگ پاپ جوان.|chart|majid-razavi danoosh mehraad-jam
sparks|جرقه‌های پاپ|مهمانی|ملودی‌های کوتاه و صدای جلو؛ از مسعود صادقلو تا ناصر زینلی و میثم ابراهیمی.|chart|masoud-sadeghloo naser-zeynali meysam-ebrahimi
requests|به درخواست جمع|مهمانی|مهدی جهانی، رضا شیری و علی یاسینی؛ نوبت انتخاب هر سه نفر می‌رسد.|chart|mehdi-jahani reza-shiri ali-yasini
bandstand|روی استیج کوچک|مهمانی|امو بند، هوروش و ایهام؛ صدای گروه‌ها را پشت سر هم مقایسه کن.|chart|emo-band hoorosh-band ehaam
avaz|نفسِ آواز|اتاق شنیدن|از همایون شجریان تا علیرضا قربانی و محمد معتمدی؛ تمرکز روی جملهٔ آوازی.|art|homayoun-shajarian alireza-ghorbani mohammad-motamedi
poem|شعر که صدا شد|اتاق شنیدن|آواز سالار عقیلی کنار سینا سرلک و علی زندوکیلی؛ کلمه را دنبال کن.|art|salar-aghili sina-sarlak ali-zand-vakili
silk|ابریشم و سیم|اتاق شنیدن|صدای محمد اصفهانی و حجت اشرف‌زاده میان دو شیوهٔ خواندن پاپ و آواز.|art|mohammad-esfahani hojat-ashrafzadeh mohammad-motamedi
cityband|صدای گروه در شهر|اتاق شنیدن|سازبندی دال و چارتار کنار آواز آرمان گرشاسبی و رستاک.|indie|daal-band chaartaar arman-garshasbi rastaak
lyrics|ترانه در نمای نزدیک|اتاق شنیدن|به روایت بمانی، چاوشی و یراحی گوش بده؛ سه بیان متفاوت یک ترانه.|indie|roozbeh-bemani mohsen-chavoshi mehdi-yarrahi
grain|بافت صدا|اتاق شنیدن|رضا یزدانی، شهرام شکوهی و امیرعباس گلاب؛ صداهایی که از اولین جمله شناخته می‌شوند.|indie|reza-yazdani shahram-shokoohi amir-abbas-golab
studio|پشت میز تنظیم|اتاق شنیدن|پاپ استودیویی از بابک مافی و مهدی یغمایی تا زانیار خسروی.|indie|babak-mafi mehdi-yaghmaei xaniar-khosravi
ink|جوهر و میکروفن|اتاق شنیدن|خط ملودی‌های معین زد، شروین و سینا حجازی را با هم بشنو.|indie|moein-z shervin sina-hejazi
generations|دو نسل آواز|اتاق شنیدن|همایون و قربانی را این بار کنار آواز فارسی هایده و حمیرا بشنو.|art|homayoun-shajarian alireza-ghorbani هایده حمیرا
credits|پس از تیتراژ|اتاق شنیدن|سه صدای آشنا برای مخاطب تلویزیون؛ احسان خواجه‌امیری، علی لهراسبی و محمد اصفهانی.|soft|ehsan-khajeh-amiri ali-lohrasbi mohammad-esfahani
`.trim().split('\n');
export const editions = rows.map(row => {
  const [slug, title, mood, description, ref, lineup] = row.split('|');
  return {id: 'room-' + slug, title, mood, description, ref, artists: lineup.split(' ')};
});
