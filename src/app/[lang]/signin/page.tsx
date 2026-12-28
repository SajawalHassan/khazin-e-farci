import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { RouteLoading } from "@/components/route-loading";
import { SignInPanel } from "@/components/sign-in-panel";
import { isGoogleSignInConfigured } from "@/lib/auth/env";
import { safeNextPath } from "@/lib/auth/redirect";
import { getViewer } from "@/lib/auth/session";
import { isLocale, t, type Locale } from "@/lib/i18n";

export async function generateMetadata({
  params,
}: PageProps<"/[lang]/signin">): Promise<Metadata> {
  const { lang } = await params;
  return {
    title: isLocale(lang) ? t(lang, "signIn") : "Sign in",
    robots: { index: false, follow: false },
  };
}

export default function SignInPage(props: PageProps<"/[lang]/signin">) {
  return (
    <Suspense fallback={<RouteLoading />}>
      <SignInContent params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function SignInContent({
  params,
  searchParams,
}: {
  params: PageProps<"/[lang]/signin">["params"];
  searchParams: PageProps<"/[lang]/signin">["searchParams"];
}) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const sp = await searchParams;
  const nextPath = safeNextPath(
    typeof sp.next === "string" ? sp.next : null,
    `/${lang}/profile`,
  );
  const viewer = await getViewer();
  if (viewer) redirect(nextPath);

  return (
    <AuthSignIn
      lang={lang as Locale}
      nextPath={nextPath}
      failed={typeof sp.error === "string" && sp.error.length > 0}
    />
  );
}

function AuthSignIn({
  lang,
  nextPath,
  failed,
}: {
  lang: Locale;
  nextPath: string;
  failed: boolean;
}) {
  return (
    <div className="auth-page">
      <header className="auth-head">
        <h1 className="page-title">{t(lang, "signIn")}</h1>
        <p className="auth-intro">{t(lang, "signInIntro")}</p>
      </header>
      <SignInPanel
        lang={lang}
        nextPath={nextPath}
        configured={isGoogleSignInConfigured()}
        initialError={failed}
      />
    </div>
  );
}
