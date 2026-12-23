import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Vazirmatn, Noto_Nastaliq_Urdu } from "next/font/google";
import "../globals.css";
import { isLocale, localeDir, localeFontClass, LOCALES } from "@/lib/i18n";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

const vazirmatn = Vazirmatn({
  variable: "--font-persian",
  subsets: ["arabic", "latin"],
  display: "swap",
});

const nastaliq = Noto_Nastaliq_Urdu({
  variable: "--font-urdu",
  subsets: ["arabic"],
  weight: ["400", "700"],
  display: "swap",
});

export function generateStaticParams() {
  return LOCALES.map((lang) => ({ lang }));
}

export const metadata: Metadata = {
  title: {
    default: "Khazin-e-Farci",
    template: "%s | Khazin-e-Farci",
  },
  description: "A Persian poetry library with Persian, Urdu, and English interface support.",
};

export default async function RootLayout({
  children,
  params,
}: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const dir = localeDir(lang);
  return (
    <html lang={lang} dir={dir} className={`${vazirmatn.variable} ${nastaliq.variable} h-full`}>
      <body className="min-h-full flex flex-col bg-background text-foreground antialiased">
        <div className={`min-h-full flex flex-col ${localeFontClass(lang)}`}>
          <SiteHeader lang={lang} />
          <main className="flex-1 container-page py-8">{children}</main>
          <SiteFooter lang={lang} />
        </div>
      </body>
    </html>
  );
}
