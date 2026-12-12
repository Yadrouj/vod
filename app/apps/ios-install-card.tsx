import Link from 'next/link';
import {Apple,ArrowLeft,Check,Share,SquarePlus} from 'lucide-react';
import styles from './apps.module.css';
export function IosInstallCard(){
  return <article id="ios" className={`${styles.edition} ${styles.iosEdition}`} data-app-edition="ios">
    <div className={styles.editionHeading}><img src="/brand/sarvnema-mark.svg" width="52" height="60" alt="لوگوی سرونما"/><div><span>iOS · iPHONE & iPAD</span><h3>سرونما <small>برای آیفون و آیپد</small></h3></div><Apple aria-hidden="true"/></div>
    <div className={styles.iosBody}><div>
      <p>بدون فایل APK، بدون اپ‌استور. سرونما را از Safari به صفحهٔ اصلی اضافه کن تا مثل یک اپ، با آیکون خودش باز شود.</p>
      <ul><li><Check size={16}/>جستجوی فیلم، سریال و موسیقی در یک اپ سبک</li><li><Check size={16}/>بازگشت به آخرین صفحه و بازیابی جای آهنگ</li><li><Check size={16}/>کنترل پخش از صفحهٔ قفل، در نسخه‌های پشتیبانی‌شدهٔ iOS</li></ul>
      <Link className={styles.secondary} href="/music">باز کردن موسیقی <ArrowLeft size={18}/></Link>
    </div><ol className={styles.iosSteps} aria-label="راهنمای نصب روی آیفون">
      <li><b>۱</b><div><strong>این صفحه را در Safari باز کن</strong><p>اگر داخل اینستاگرام یا تلگرام هستی، از منوی آن برنامه «باز کردن در Safari» را انتخاب کن.</p></div></li>
      <li><Share size={21} aria-hidden="true"/><div><strong>اشتراک‌گذاری، سپس افزودن به صفحهٔ اصلی</strong><p><bdi>Share → Add to Home Screen</bdi>؛ در بعضی نسخه‌ها ابتدا منوی بیشتر را باز کن.</p></div></li>
      <li><SquarePlus size={21} aria-hidden="true"/><div><strong>با نام سرونما اضافه کن</strong><p>اگر <bdi>Open as Web App</bdi> را می‌بینی، روشن نگه دار و <bdi>Add</bdi> را بزن. بعد، سرونما را از آیکون تازه باز کن.</p></div></li>
    </ol></div>
    <p className={styles.iosNote}>برای شروع موسیقی یک بار پخش را لمس کن. اگر iOS اپ را از حافظه خارج کند، صفحه و جای آهنگ بازیابی می‌شوند؛ ممکن است برای ادامهٔ صدا دوباره پخش را بزنی. در برگشت عادی، پخش‌کننده دوباره ساخته نمی‌شود.</p>
  </article>;
}
