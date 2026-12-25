import Link from "next/link";
import type { LandingSeoContent } from "@/lib/landing-seo";

export function LandingSeoContent({ content }: { content: LandingSeoContent }) {
  const locale = content.locale ?? "fa";
  return (
    <section className="landing-seo-content" aria-labelledby={`${content.id}-title`} dir={locale === "fa" ? "rtl" : "ltr"}>
      <div className="landing-seo-intro">
        <p>{content.eyebrow}</p>
        <h2 id={`${content.id}-title`}>{content.heading}</h2>
        <div>{content.intro}</div>
        <nav className="landing-seo-links" aria-label={locale === "fa" ? "پیوندهای کاربردی" : locale === "hi" ? "उपयोगी लिंक" : "Useful links"}>
          {content.links.map((link) => <Link key={link.href} href={link.href}>{link.label}</Link>)}
        </nav>
      </div>
      <div className="landing-seo-faq" aria-label={locale === "fa" ? "پرسش‌های متداول" : locale === "hi" ? "अक्सर पूछे जाने वाले सवाल" : "Frequently asked questions"}>
        {content.faqs.map((faq, index) => (
          <details key={faq.question} open={index === 0}>
            <summary>{faq.question}</summary>
            <p>{faq.answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
