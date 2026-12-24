import { normalizePersianLetters } from "./normalize";

/**
 * Versioned list of Persian grammatical function words excluded from the
 * vocabulary by default (VOCAB_STOPWORDS_VERSION). Content words are never
 * added here; toggling VOCAB_INCLUDE_STOPWORDS changes the methodology hash.
 */
const RAW_STOPWORDS = [
  // Prepositions, postpositions and particles
  "از", "به", "با", "بر", "در", "برای", "تا", "سوی", "سو", "رو", "روی", "اندر",
  "فراز", "فرود", "پس", "پیش", "نزد", "نزدیک", "میان", "درون", "بیرون", "بالا",
  "پایین", "را", "وز", "بس", "جز", "غیر", "حد", "گونه", "سان", "وار",
  // Conjunctions and discourse markers
  "و", "یا", "اما", "ولی", "لیکن", "اگر", "چون", "چنان", "چنانکه", "که", "آنکه",
  "همچنین", "نیز", "هم", "بنابراین", "ازینرو", "نه", "بل", "الا", "ای", "آیا", "مگر",
  "وقتیکه", "هنگامیکه", "چندی", "هرچند", "اگرچه", "بااینحال",
  // Pronouns and determiners
  "من", "تو", "او", "ما", "شما", "ایشان", "آن", "این", "آنها", "اینها", "وی",
  "خود", "یکدیگر", "همدیگر", "هر", "هیچ", "کسی", "چیزی", "کدام", "چی", "چند",
  "چیز", "کس", "همه", "تمام", "دیگر", "سایر", "بسیاری", "چندین", "ین", "ان",
  // Copulas, auxiliaries and common light verbs
  "است", "بود", "بودن", "شود", "شد", "شده", "باشد", "باید", "میشود", "میشد",
  "میتواند", "میخواهد", "میبایست", "هست", "هستند", "اند", "اید", "یم", "یت",
  "یند", "گشت", "گردد", "گردید", "دارد", "دارند", "داشت", "داشتن", "می", "ب", "ن",
  // Interrogatives
  "چرا", "چگونه", "چطور", "کجا", "کی", "چیست", "کجاست", "چونکه",
] as const;

export const PERSIAN_STOPWORDS: ReadonlySet<string> = new Set(
  RAW_STOPWORDS.map((w) => normalizePersianLetters(w)),
);
