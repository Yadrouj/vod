import Link from 'next/link';
import { PRIMARY_SECTIONS } from '@/lib/site-navigation';
import { APP_WEB_ORIGIN } from '@/lib/app-origin';
import { instagramProfile } from '@/lib/yalda';
import type { Locale } from '@/lib/i18n';
import { CommunityLinks } from './community-links';
import { YaldaPlaylistLink } from './yalda-playlist-link';
import { sectionLabel } from './section-label';
import styles from './site-section-links.module.css';

export function SiteSectionLinks({ locale }: { locale: Locale }) {
  const fa = locale === 'fa', hi = locale === 'hi';
  return <footer className={styles.footer} data-site-footer dir={fa ? "rtl" : "ltr"}>
    <p><strong>{locale === 'fa' ? 'سرونما' : 'SarvNema'}</strong> · {locale === 'fa' ? 'موتور جستجوی فیلم، سریال و موسیقی' : locale === "hi" ? "फ़िल्मों, सीरीज़ और संगीत का सर्च इंजन" : 'Film, series and music search engine'}</p>
    <nav aria-label={locale === 'fa' ? 'یافتن اثر' : locale === "hi" ? "नाम से खोजें" : 'Find a title'}>
      <Link href="/discover" prefetch={false}>{locale === 'fa' ? 'جستجوی توصیفی' : locale === "hi" ? "विवरण से खोजें" : 'Search by description'}</Link>
      <Link href="/torrents" prefetch={false}>{locale === 'fa' ? 'جستجوی تورنت' : locale === "hi" ? "टॉरेंट खोजें" : 'Find torrents'}</Link>
      <Link href="/classics" prefetch={false}>{locale === 'fa' ? 'سینمای قدیم ایران' : locale === "hi" ? "ईरानी क्लासिक्स" : 'Iranian classics'}</Link>
      <Link href="/request" prefetch={false}>{locale === 'fa' ? 'درخواست فیلم، سریال یا موسیقی' : locale === "hi" ? "फ़िल्म, सीरीज़ या गाने की फ़रमाइश करें" : 'Request a film, series or song'}</Link>
    </nav>
    <nav aria-label={fa ? "بخش‌های اصلی سرونما" : hi ? "मुख्य मेन्यू" : "Main sections"}>
      {PRIMARY_SECTIONS.map(item => <Link key={item.href} href={item.href}>{sectionLabel(item, locale)}</Link>)}
    </nav>
    <nav aria-label={fa ? "هنرمندان و راهنما" : hi ? "कलाकार और मदद" : "Artists and help"}>
      <Link href="/people">{fa ? "بازیگران و عوامل" : hi ? "कलाकार और टीम" : "Cast and crew"}</Link>
      <Link href="/people/directors">{fa ? "کارگردان‌ها" : hi ? "निर्देशक" : "Directors"}</Link>
      <Link href="/music/artists">{fa ? "خوانندگان" : hi ? "गायक" : "Singers"}</Link>
      <Link href="/updates">{fa ? "تازه‌های آرشیو" : hi ? "संग्रह में नया" : "Archive updates"}</Link>
      <Link href="/apps">{fa ? "اپلیکیشن‌ها و Android TV" : hi ? "ऐप और Android TV" : "Apps and Android TV"}</Link>
      <Link href="/developers">{fa ? "MCP و توسعه‌دهندگان" : hi ? "MCP और डेवलपर" : "MCP and developers"}</Link>
      <Link href={"/search-guide/"+locale}>{fa ? "راهنمای جستجو و پرسش‌ها" : hi ? "खोज गाइड और सवाल" : "Search guide and FAQs"}</Link>
    </nav>
    <YaldaPlaylistLink locale={locale} />
    <CommunityLinks locale={locale} alternate={APP_WEB_ORIGIN} instagram={instagramProfile()} />
  </footer>;
}
