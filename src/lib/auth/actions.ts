"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isLocale } from "@/lib/i18n";
import { getAuth } from "./server";

export async function signOutAction(formData: FormData) {
  const rawLang = formData.get("lang");
  const lang = typeof rawLang === "string" && isLocale(rawLang) ? rawLang : "fa";
  const auth = getAuth();
  if (auth) {
    await auth.api.signOut({ headers: await headers() });
  }
  redirect(`/${lang}`);
}
