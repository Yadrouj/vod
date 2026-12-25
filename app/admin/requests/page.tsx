import { cookies } from "next/headers";
import Link from "next/link";
import { Clapperboard, Inbox, Music, Tv } from "lucide-react";
import { ADMIN_COOKIE, validAdminSession } from "@/lib/admin-auth";
import { listMediaRequests, statuses } from "@/lib/media-requests";
import { getLocale } from "@/lib/server-locale";
import { RequestActions } from "./request-actions";
import styles from "./requests.module.css";

export const dynamic = "force-dynamic";
const icons = { film: Clapperboard, series: Tv, music: Music };

export default async function RequestInbox({ searchParams }: {
  searchParams: Promise<{ status?: string; page?: string }>;
}) {
  // The login layout and the page can render in parallel.
  if (!validAdminSession((await cookies()).get(ADMIN_COOKIE)?.value)) return null;
  const fa = await getLocale() === "fa";
  const locale = fa ? "fa-IR" : "en";
  const query = await searchParams;
  const status = statuses.find(value => value === query.status) ?? "new";
  const labels = fa ? { new: "جدید", reviewed: "بررسی‌شده", resolved: "انجام‌شده" }
    : { new: "New", reviewed: "Reviewed", resolved: "Resolved" };
  const kinds = fa ? { film: "فیلم", series: "سریال", music: "موسیقی" }
    : { film: "Film", series: "Series", music: "Music" };
  const format = new Intl.DateTimeFormat(locale, { timeZone: "Asia/Tehran", dateStyle: "medium", timeStyle: "short" });
  let inbox;
  try { inbox = listMediaRequests(status, Number(query.page)); }
  catch { return <main className={styles.main} role="alert">{fa ? "دریافت درخواست‌ها ممکن نشد. دوباره تلاش کنید." : "Could not load requests. Please retry."}</main>; }
  const { items, page, pages, counts } = inbox;
  return (
    <main className={styles.main}>
      <header>
        <h1><Inbox aria-hidden />{fa ? "درخواست‌های کاربران" : "Media requests"}</h1>
        <Link href="/admin">{fa ? "بازگشت به مدیریت" : "Back to admin"}</Link>
      </header>
      <nav aria-label={fa ? "وضعیت درخواست" : "Request status"}>
        {statuses.map(value => (
          <Link key={value} aria-current={value === status ? "page" : undefined} href={"/admin/requests?status=" + value}>
            {labels[value]} <b>{counts[value].toLocaleString(locale)}</b>
          </Link>
        ))}
      </nav>
      {!items.length && <p className={styles.empty}>{fa ? "در این بخش درخواستی نیست." : "No requests in this section."}</p>}
      {items.map(item => {
        const Icon = icons[item.kind];
        return (
          <article key={item.id}>
            <div className={styles.meta}>
              <span><Icon size={17} aria-hidden />{kinds[item.kind]}</span>
              <time dateTime={new Date(item.createdAt).toISOString()}>{format.format(item.createdAt)}</time>
              <code dir="ltr">#{item.id}</code>
            </div>
            <h2><bdi>{item.title}</bdi></h2>
            {item.location && <p><strong>{fa ? "محل دسترسی" : "Where to find it"}</strong> <bdi>{item.location}</bdi></p>}
            {item.sourceUrl && <p><strong>{fa ? "نشانی پیشنهادی کاربر" : "User-supplied URL"}</strong> <bdi dir="ltr">{item.sourceUrl}</bdi></p>}
            {item.details && <p className={styles.details}><bdi>{item.details}</bdi></p>}
            <RequestActions id={item.id} status={item.status} fa={fa} />
          </article>
        );
      })}
      {pages > 1 && (
        <footer>
          {page > 1 && <Link href={"/admin/requests?status=" + status + "&page=" + (page - 1)}>{fa ? "قبلی" : "Previous"}</Link>}
          <span>{page.toLocaleString(locale)} / {pages.toLocaleString(locale)}</span>
          {page < pages && <Link href={"/admin/requests?status=" + status + "&page=" + (page + 1)}>{fa ? "بعدی" : "Next"}</Link>}
        </footer>
      )}
    </main>
  );
}
