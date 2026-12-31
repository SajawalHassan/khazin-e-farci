import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { RouteLoading } from "@/components/route-loading";
import { CustomSubmitForm } from "@/components/custom-submit-form";
import { getViewer } from "@/lib/auth/session";
import { isLocale, t } from "@/lib/i18n";
import { getRequestTranslationQuota } from "@/lib/translations/server-quota";

export async function generateMetadata({
  params,
}: PageProps<"/[lang]/submit">): Promise<Metadata> {
  const { lang } = await params;
  return {
    title: isLocale(lang) ? t(lang, "submitTitle") : "Submit Persian or Urdu text",
    robots: { index: false, follow: false },
  };
}

export default function SubmitPage(props: PageProps<"/[lang]/submit">) {
  return (
    <Suspense fallback={<RouteLoading />}>
      <SubmitContent params={props.params} />
    </Suspense>
  );
}

async function SubmitContent({ params }: { params: PageProps<"/[lang]/submit">["params"] }) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const viewer = await getViewer();
  if (!viewer) {
    redirect(`/${lang}/signin?next=${encodeURIComponent(`/${lang}/submit`)}`);
  }
  const quota = await getRequestTranslationQuota(viewer.userId);
  return (
    <div className="submit-page-wrap">
      <header className="page-head">
        <div className="page-head-copy">
          <h1 className="page-title">{t(lang, "submitTitle")}</h1>
          <p className="page-intro">{t(lang, "submitIntro")}</p>
        </div>
      </header>
      <CustomSubmitForm lang={lang} initialQuota={quota} />
    </div>
  );
}
