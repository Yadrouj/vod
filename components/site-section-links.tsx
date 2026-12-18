import Link from 'next/link';
import { PRIMARY_SECTIONS } from '@/lib/site-navigation';
import { APP_WEB_ORIGIN } from '@/lib/app-origin';
import { instagramProfile } from '@/lib/yalda';
import type { Locale } from '@/lib/i18n';
import { CommunityLinks } from './community-links';
import { YaldaPlaylistLink } from './yalda-playlist-link';
import styles from './site-section-links.module.css';

export function SiteSectionLinks({ locale, yaldaMode }: { locale: Locale; yaldaMode: string }) {
  return <footer className={styles.footer} data-site-footer dir="rtl">
    <p><strong>سرونما</strong> · موتور جستجوی فیلم، سریال و موسیقی</p>
    <nav aria-label="بخش‌های اصلی سرونما">{PRIMARY_SECTIONS.map(item => <Link key={item.href} href={item.href}>{item.label}</Link>)}</nav>
    <nav aria-label="هنرمندان و راهنما"><Link href="/people">بازیگران و عوامل</Link><Link href="/people/directors">کارگردان‌ها</Link><Link href="/music/artists">خوانندگان</Link><Link href="/updates">تازه‌های آرشیو</Link><Link href="/apps">اپلیکیشن‌ها و Android TV</Link><Link href="/developers">MCP و توسعه‌دهندگان</Link></nav>
    <YaldaPlaylistLink locale={locale} />
    <CommunityLinks locale={locale} alternate={APP_WEB_ORIGIN} instagram={instagramProfile()} yaldaMode={yaldaMode} />
  </footer>;
}
