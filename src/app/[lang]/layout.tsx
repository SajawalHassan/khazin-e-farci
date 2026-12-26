import { notFound } from "next/navigation";
import type { Metadata } from "next";
import {
  Noto_Naskh_Arabic,
  Noto_Nastaliq_Urdu,
  Roboto,
  Vazirmatn,
} from "next/font/google";
import "../globals.css";
import { isLocale, localeDir, localeFontClass, LOCALES, t } from "@/lib/i18n";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

const vazirmatn = Vazirmatn({
  variable: "--font-vazirmatn",
  subsets: ["arabic", "latin"],
  display: "swap",
});

const roboto = Roboto({
  variable: "--font-en",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const nastaliq = Noto_Nastaliq_Urdu({
  variable: "--font-urdu-display",
  subsets: ["arabic"],
  weight: ["400", "700"],
  display: "swap",
});

const naskh = Noto_Naskh_Arabic({
  variable: "--font-urdu-body",
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

export function generateStaticParams() {
  return LOCALES.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: LayoutProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) {
    return { title: "Khazin-e-Farci" };
  }
  return {
    title: {
      default: `${t(lang, "brand")} — ${t(lang, "tagline")}`,
      template: `%s · ${t(lang, "brand")}`,
    },
    description: t(lang, "tagline"),
  };
}

export default async function RootLayout({
  children,
  params,
}: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dir = localeDir(lang);
  return (
    <html
      lang={lang}
      dir={dir}
      className={`${vazirmatn.variable} ${roboto.variable} ${nastaliq.variable} ${naskh.variable}`}
    >
      <body>
        <a className="skip-link" href="#main">
          {t(lang, "skipToContent")}
        </a>
        <div className={`site-frame ${localeFontClass(lang)}`}>
          <SiteHeader lang={lang} />
          <main id="main" tabIndex={-1} className="site-main container-page">
            {children}
          </main>
          <SiteFooter lang={lang} />
        </div>
      </body>
    </html>
  );
}
