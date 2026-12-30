import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { RouteLoading } from "@/components/route-loading";
import { getViewer } from "@/lib/auth/session";
import { viewerIsAdmin } from "@/lib/auth/admin";
import { getOwnerSubmissions } from "@/lib/community/queries";
import { getPoemNotes, getSavedCouplets, getSavedPoems } from "@/lib/account/queries";
import { isLocale, t, type Locale } from "@/lib/i18n";
import { ProfileView } from "./profile-view";

export async function generateMetadata({
  params,
}: PageProps<"/[lang]/profile">): Promise<Metadata> {
  const { lang } = await params;
  return {
    title: isLocale(lang) ? t(lang, "profile") : "Profile",
    robots: { index: false, follow: false },
  };
}

export default function ProfilePage(props: PageProps<"/[lang]/profile">) {
  return (
    <Suspense fallback={<RouteLoading />}>
      <ProfileContent params={props.params} />
    </Suspense>
  );
}

async function ProfileContent({ params }: { params: PageProps<"/[lang]/profile">["params"] }) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const viewer = await getViewer();
  if (!viewer) {
    redirect(`/${lang}/signin?next=${encodeURIComponent(`/${lang}/profile`)}`);
  }
  const [savedPoems, savedCouplets, notes, submissions] = await Promise.all([
    getSavedPoems(viewer.userId),
    getSavedCouplets(viewer.userId),
    getPoemNotes(viewer.userId),
    getOwnerSubmissions(viewer.userId),
  ]);
  return (
    <ProfileView
      lang={lang as Locale}
      viewer={viewer}
      savedPoems={savedPoems}
      savedCouplets={savedCouplets}
      notes={notes}
      submissions={submissions}
      isAdmin={viewerIsAdmin(viewer)}
    />
  );
}
