import Link from "next/link";
import { BRAND_MARK, BRAND_NAME, BRAND_NAME_FA, BRAND_SLOGAN, BRAND_SLOGAN_FA } from "@/lib/brand";
import type { Locale } from "@/lib/i18n";

type BrandLogoProps = {
  locale: Locale;
  className?: string;
  compact?: boolean;
  showSlogan?: boolean;
  href?: string;
};

export function BrandLogo({
  locale,
  className,
  compact = false,
  showSlogan = true,
  href = "/",
}: BrandLogoProps) {
  const isFa = locale === "fa";
  const label = isFa ? BRAND_NAME_FA : BRAND_NAME;
  const slogan = isFa ? BRAND_SLOGAN_FA : locale === "hi" ? "फ़िल्में, सीरीज़ और संगीत" : BRAND_SLOGAN;

  return (
    <Link
      className={["brand-logo", compact ? "brand-logo-compact" : "", className ?? ""].filter(Boolean).join(" ")}
      href={href}
      aria-label={label}
    >
      <span className="brand-mark" aria-hidden="true">
        <span className="brand-emblem" style={{ backgroundImage: "url(" + BRAND_MARK + ")" }} />
      </span>
      <span className="brand-copy">
        <span className="brand-word">{label}</span>
        {showSlogan && !compact && <span className="brand-slogan">{slogan}</span>}
      </span>
      <span data-yalda-brand-trim aria-hidden="true" />
    </Link>
  );
}
