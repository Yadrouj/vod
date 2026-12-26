import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LandingEntry } from "@/components/landing-entry";
import { LandingSeoContent } from "@/components/landing-seo-content";
import { StructuredData } from "@/components/structured-data";
import { filmLandingContent, landingJsonLd } from "@/lib/landing-seo";
import { absoluteUrl, titleMetadata } from "@/lib/seo";
import { isLocale, SUPPORTED_LOCALES } from "@/lib/i18n";

type Props = {params:Promise<{locale:string}>};
export function generateStaticParams() { return SUPPORTED_LOCALES.map(locale=>({locale})); }

export async function generateMetadata({params}:Props):Promise<Metadata> {
  const {locale}=await params;
  if(!isLocale(locale))notFound();
  const content=filmLandingContent(locale), pathname="/search-guide/"+locale;
  return {
    ...titleMetadata({title:content.metaTitle,description:content.description,pathname,keywords:content.keywords}),
    title:{absolute:content.metaTitle},
    alternates:{canonical:absoluteUrl(pathname),languages:{
      "fa":absoluteUrl("/search-guide/fa"),"en":absoluteUrl("/search-guide/en"),"hi":absoluteUrl("/search-guide/hi"),"x-default":absoluteUrl("/search-guide/en"),
    }},
  };
}

export default async function SearchGuide({params}:Props) {
  const {locale}=await params;
  if(!isLocale(locale))notFound();
  const content=filmLandingContent(locale);
  return <main className="shell" lang={locale} dir={locale==="fa"?"rtl":"ltr"}>
    <StructuredData data={landingJsonLd(content,"/search-guide/"+locale)}/>
    <LandingEntry locale={locale}/>
    <div className="wrap" style={{maxWidth:1040,paddingBlock:36}}>
      <nav aria-label="Languages" style={{display:"flex",gap:18,flexWrap:"wrap",marginBottom:24}}>
        <Link href="/search-guide/fa" hrefLang="fa" lang="fa">فارسی</Link>
        <Link href="/search-guide/en" hrefLang="en" lang="en">English</Link>
        <Link href="/search-guide/hi" hrefLang="hi" lang="hi">हिन्दी</Link>
      </nav>
      <h2 style={{fontSize:"clamp(24px,4vw,48px)",lineHeight:1.3,marginBottom:18}}>{content.title}</h2>
      <LandingSeoContent content={content}/>
      <nav className="landing-seo-links" style={{marginBlock:24}}>
        <Link href="/discover">{locale==="fa"?"جستجوی توصیفی":locale==="hi"?"विवरण से खोजें":"Search by description"}</Link>
        <Link href="/classics">{locale==="fa"?"سینمای قدیم ایران":locale==="hi"?"ईरानी क्लासिक्स":"Iranian classics"}</Link>
        <Link href="/music?indian=1">{locale==="fa"?"موسیقی هند":locale==="hi"?"भारतीय संगीत":"Indian music"}</Link>
        <Link href="/torrents">{locale==="fa"?"جستجوی تورنت":locale==="hi"?"टॉरेंट खोजें":"Torrent search"}</Link>
      </nav>
    </div>
  </main>;
}
