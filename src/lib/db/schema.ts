import {
  pgTable,
  integer,
  text,
  boolean,
  timestamp,
  primaryKey,
  index,
  uniqueIndex,
  jsonb,
  uuid,
} from "drizzle-orm/pg-core";
import { authUsers } from "./auth-schema";

export { authUsers, authSessions, authAccounts, authVerifications } from "./auth-schema";

export const ingestSnapshots = pgTable("ingest_snapshot", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  sourceRepo: text("source_repo").notNull(),
  sourceCommitSha: text("source_commit_sha").notNull(),
  schemaVersion: integer("schema_version"),
  generatedAtUtc: timestamp("generated_at_utc", { withTimezone: true }),
  poetsCount: integer("poets_count"),
  poemsCount: integer("poems_count"),
  importedAt: timestamp("imported_at", { withTimezone: true }).notNull().defaultNow(),
});

export const poets = pgTable(
  "poets",
  {
    id: integer("id").primaryKey(),
    slug: text("slug").notNull(),
    fullUrl: text("full_url").notNull(),
    nameFa: text("name_fa").notNull(),
    nicknameFa: text("nickname_fa"),
    descriptionFa: text("description_fa"),
    imageUrl: text("image_url"),
    birthYearLHijri: integer("birth_year_lhijri"),
    validBirthDate: boolean("valid_birth_date").notNull().default(false),
    deathYearLHijri: integer("death_year_lhijri"),
    validDeathDate: boolean("valid_death_date").notNull().default(false),
    birthPlace: text("birth_place"),
    deathPlace: text("death_place"),
    birthLocationId: integer("birth_location_id"),
    deathLocationId: integer("death_location_id"),
    pinOrder: integer("pin_order"),
  },
  (t) => [
    uniqueIndex("poets_slug_uq").on(t.slug),
    uniqueIndex("poets_full_url_uq").on(t.fullUrl),
    index("poets_name_idx").on(t.nameFa),
  ],
);

export const poetCenturies = pgTable(
  "poet_century",
  {
    poetId: integer("poet_id")
      .notNull()
      .references(() => poets.id, { onDelete: "cascade" }),
    centuryAh: integer("century_ah").notNull(),
    source: text("source").notNull().default("known_date"),
  },
  (t) => [
    primaryKey({ columns: [t.poetId, t.centuryAh] }),
    index("poet_century_century_idx").on(t.centuryAh),
  ],
);

export const categories = pgTable(
  "categories",
  {
    id: integer("id").primaryKey(),
    poetId: integer("poet_id")
      .notNull()
      .references(() => poets.id, { onDelete: "cascade" }),
    parentId: integer("parent_id"),
    slug: text("slug").notNull(),
    fullUrl: text("full_url").notNull(),
    titleFa: text("title_fa").notNull(),
    descriptionFa: text("description_fa"),
    descriptionHtml: text("description_html"),
    catType: text("cat_type"),
    tocStyle: text("toc_style"),
    orderIndex: integer("order_index").notNull().default(0),
  },
  (t) => [
    uniqueIndex("categories_full_url_uq").on(t.fullUrl),
    index("categories_poet_idx").on(t.poetId),
    index("categories_parent_idx").on(t.parentId),
  ],
);

export const poems = pgTable(
  "poems",
  {
    id: integer("id").primaryKey(),
    catId: integer("cat_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
    poetId: integer("poet_id")
      .notNull()
      .references(() => poets.id, { onDelete: "cascade" }),
    slug: text("slug").notNull(),
    fullUrl: text("full_url").notNull(),
    titleFa: text("title_fa").notNull(),
    fullTitleFa: text("full_title_fa"),
    sourceName: text("source_name"),
    sourceUrlSlug: text("source_url_slug"),
    poemSummaryFa: text("poem_summary_fa"),
    rhymeLetters: text("rhyme_letters"),
    metre: text("metre"),
    format: text("format"),
    orderIndex: integer("order_index").notNull().default(0),
    coupletsCount: integer("couplets_count"),
  },
  (t) => [
    uniqueIndex("poems_full_url_uq").on(t.fullUrl),
    index("poems_cat_idx").on(t.catId),
    index("poems_poet_idx").on(t.poetId),
    index("poems_title_idx").on(t.titleFa),
  ],
);

export const poemSections = pgTable(
  "poem_sections",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    poemId: integer("poem_id")
      .notNull()
      .references(() => poems.id, { onDelete: "cascade" }),
    sectionIndex: integer("section_index").notNull(),
    number: integer("number"),
    sectionType: text("section_type"),
    verseType: text("verse_type"),
    rhymeLetters: text("rhyme_letters"),
    plainTextFa: text("plain_text_fa"),
    coupletsCount: integer("couplets_count"),
  },
  (t) => [
    uniqueIndex("poem_sections_uq").on(t.poemId, t.sectionIndex),
    index("poem_sections_poem_idx").on(t.poemId),
  ],
);

export const verses = pgTable(
  "verses",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    poemId: integer("poem_id")
      .notNull()
      .references(() => poems.id, { onDelete: "cascade" }),
    sectionIndex: integer("section_index").notNull().default(0),
    vOrder: integer("v_order").notNull(),
    position: text("position").notNull(),
    coupletIndex: integer("couplet_index").notNull(),
    textFa: text("text_fa").notNull(),
    coupletSummaryFa: text("couplet_summary_fa"),
  },
  (t) => [
    uniqueIndex("verses_uq").on(t.poemId, t.vOrder),
    index("verses_poem_idx").on(t.poemId),
    index("verses_couplet_idx").on(t.poemId, t.coupletIndex),
  ],
);

export const uiStrings = pgTable(
  "ui_strings",
  {
    locale: text("locale").notNull(),
    key: text("key").notNull(),
    value: text("value").notNull(),
    status: text("status").notNull().default("active"),
  },
  (t) => [primaryKey({ columns: [t.locale, t.key] })],
);

// Poet descriptions and birth/death data generated on demand (machine-labeled cache)
export const poetTranslations = pgTable(
  "poet_translations",
  {
    poetId: integer("poet_id")
      .notNull()
      .references(() => poets.id, { onDelete: "cascade" }),
    locale: text("locale").notNull(),
    name: text("name"),
    biography: text("biography"),
    description: text("description"),
    descriptionSource: text("description_source"), // ganjoor_description_translated|generated_without_description
    birthPlaceEn: text("birth_place_en"),
    deathPlaceEn: text("death_place_en"),
    birthYearText: text("birth_year_text"),
    deathYearText: text("death_year_text"),
    sourceHash: text("source_hash"),
    status: text("status").notNull().default("ready"), // pending|ready|failed
    errorCode: text("error_code"),
    attemptCount: integer("attempt_count").notNull().default(0),
    leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
    promptVersion: text("prompt_version"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    sourceType: text("source_type").notNull().default("human"), // human|machine|imported
    provider: text("provider"),
    modelVersion: text("model_version"),
    sourceUrl: text("source_url"),
    license: text("license"),
    isMachineLabeled: boolean("is_machine_labeled").notNull().default(false),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    isActive: boolean("is_active").notNull().default(true),
  },
  (t) => [
    primaryKey({ columns: [t.poetId, t.locale] }),
    index("poet_translations_locale_idx").on(t.locale),
    index("poet_translations_status_idx").on(t.status),
  ],
);

export const categoryTranslations = pgTable(
  "category_translations",
  {
    categoryId: integer("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
    locale: text("locale").notNull(),
    title: text("title"),
    description: text("description"),
    sourceType: text("source_type").notNull().default("human"),
    provider: text("provider"),
    sourceUrl: text("source_url"),
    license: text("license"),
    isMachineLabeled: boolean("is_machine_labeled").notNull().default(false),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    isActive: boolean("is_active").notNull().default(true),
  },
  (t) => [primaryKey({ columns: [t.categoryId, t.locale] })],
);

export const poemTranslations = pgTable(
  "poem_translations",
  {
    poemId: integer("poem_id")
      .notNull()
      .references(() => poems.id, { onDelete: "cascade" }),
    locale: text("locale").notNull(),
    title: text("title"),
    bodyFormat: text("body_format").notNull().default("verses_json"), // plain|verses_json
    bodyText: text("body_text"),
    bodyJson: jsonb("body_json"),
    summary: text("summary"),
    summarySource: text("summary_source"), // ganjoor_summary_translated|generated_from_poem
    sourceHash: text("source_hash"),
    promptVersion: text("prompt_version"),
    glossaryVersion: text("glossary_version"),
    status: text("status").notNull().default("ready"), // pending|ready|failed
    errorCode: text("error_code"),
    attemptCount: integer("attempt_count").notNull().default(0),
    leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    sourceType: text("source_type").notNull().default("human"), // human|machine|imported
    provider: text("provider"),
    modelVersion: text("model_version"),
    sourceUrl: text("source_url"),
    license: text("license"),
    qualityNotes: text("quality_notes"),
    isMachineLabeled: boolean("is_machine_labeled").notNull().default(false),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.poemId, t.locale] }),
    index("poem_translations_locale_idx").on(t.locale),
    index("poem_translations_status_idx").on(t.status),
  ],
);

export const translationRateLimits = pgTable(
  "translation_rate_limits",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    bucketType: text("bucket_type").notNull(), // ip|ip_day|user|user_day|global_day
    bucketKey: text("bucket_key").notNull(),
    count: integer("count").notNull().default(0),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("translation_rate_limits_bucket_uq").on(t.bucketType, t.bucketKey)],
);

export const sourceCredits = pgTable("source_credits", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  scope: text("scope").notNull(), // dataset|annotation|translation|poem
  refId: text("ref_id"),
  label: text("label").notNull(),
  url: text("url"),
  license: text("license"),
  requiredText: text("required_text"),
});

// Persistent, reusable global Persian-English dictionary (general lexical meanings only).
export const globalDictionary = pgTable(
  "global_dictionary",
  {
    wordKey: text("word_key").primaryKey(),
    surfaceDisplay: text("surface_display").notNull(),
    lemma: text("lemma"),
    romanUrdu: text("roman_urdu").notNull().default(""),
    enEquivalent: text("en_equivalent").notNull(),
    definition: text("definition").notNull(),
    pos: text("pos").array().notNull(),
    methodologyHash: text("methodology_hash").notNull(),
    status: text("status").notNull().default("ready"), // pending|ready|failed
    errorCode: text("error_code"),
    attemptCount: integer("attempt_count").notNull().default(0),
    leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
    promptVersion: text("prompt_version"),
    modelVersion: text("model_version"),
    provider: text("provider"),
    sourceType: text("source_type").notNull().default("machine"), // human|machine|imported
    isMachineLabeled: boolean("is_machine_labeled").notNull().default(true),
    isActive: boolean("is_active").notNull().default(true),
    sourcePoemId: integer("source_poem_id").references(() => poems.id, { onDelete: "set null" }),
    seenCount: integer("seen_count").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("global_dictionary_status_idx").on(t.status),
    index("global_dictionary_methodology_idx").on(t.methodologyHash),
    index("global_dictionary_lemma_idx").on(t.lemma),
  ],
);

// Per-poem cached vocabulary state and lease, independent of poem_translations.
export const poemVocabularies = pgTable(
  "poem_vocabularies",
  {
    poemId: integer("poem_id")
      .notNull()
      .references(() => poems.id, { onDelete: "cascade" }),
    locale: text("locale").notNull(),
    sourceHash: text("source_hash"),
    methodologyHash: text("methodology_hash"),
    bodyFormat: text("body_format").notNull().default("words_json"),
    bodyJson: jsonb("body_json"),
    status: text("status").notNull().default("ready"), // pending|ready|failed
    errorCode: text("error_code"),
    attemptCount: integer("attempt_count").notNull().default(0),
    leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
    promptVersion: text("prompt_version"),
    provider: text("provider"),
    modelVersion: text("model_version"),
    sourceType: text("source_type").notNull().default("machine"),
    isMachineLabeled: boolean("is_machine_labeled").notNull().default(true),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    qualityNotes: text("quality_notes"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.poemId, t.locale] }),
    index("poem_vocabularies_locale_idx").on(t.locale),
    index("poem_vocabularies_status_idx").on(t.status),
  ],
);

// Per-poem layer: occurrences, grounding and poem-specific contextual meanings.
// General lexical meanings live only in global_dictionary.
export const poemVocabularyWords = pgTable(
  "poem_vocabulary_words",
  {
    poemId: integer("poem_id")
      .notNull()
      .references(() => poems.id, { onDelete: "cascade" }),
    wordKey: text("word_key")
      .notNull()
      .references(() => globalDictionary.wordKey, { onDelete: "cascade" }),
    surface: text("surface").notNull(),
    occurrences: integer("occurrences").notNull().default(1),
    unitKeys: text("unit_keys").array().notNull(),
    contextExcerpt: text("context_excerpt"),
    contextualMeaning: text("contextual_meaning"),
    isPoemSpecific: boolean("is_poem_specific").notNull().default(false),
  },
  (t) => [
    primaryKey({ columns: [t.poemId, t.wordKey] }),
    index("poem_vocabulary_words_word_key_idx").on(t.wordKey),
  ],
);

// Personal library: all rows are owned by a Better Auth user and private.
export const savedPoems = pgTable(
  "saved_poems",
  {
    userId: text("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    poemId: integer("poem_id")
      .notNull()
      .references(() => poems.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.poemId] }),
    index("saved_poems_user_idx").on(t.userId),
    index("saved_poems_poem_idx").on(t.poemId),
  ],
);

export const savedCouplets = pgTable(
  "saved_couplets",
  {
    userId: text("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    poemId: integer("poem_id")
      .notNull()
      .references(() => poems.id, { onDelete: "cascade" }),
    coupletKey: text("couplet_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.poemId, t.coupletKey] }),
    index("saved_couplets_user_idx").on(t.userId),
  ],
);

export const poemNotes = pgTable(
  "poem_notes",
  {
    userId: text("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    poemId: integer("poem_id")
      .notNull()
      .references(() => poems.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.poemId] }),
    index("poem_notes_user_idx").on(t.userId),
  ],
);

// User-submitted Persian texts (typed or transcribed from a photo) with machine translation.
export const customSubmissions = pgTable(
  "custom_submissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    sourceType: text("source_type").notNull(), // text|photo
    visibility: text("visibility").notNull().default("private"), // private|public
    moderationStatus: text("moderation_status").notNull().default("visible"), // visible|removed
    sourceUnits: jsonb("source_units").notNull(),
    translationBody: jsonb("translation_body").notNull(),
    vocabularyBody: jsonb("vocabulary_body"),
    provider: text("provider").notNull(),
    modelVersion: text("model_version"),
    promptVersion: text("prompt_version"),
    glossaryVersion: text("glossary_version"),
    isMachineLabeled: boolean("is_machine_labeled").notNull().default(true),
    removedAt: timestamp("removed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("custom_submissions_user_idx").on(t.userId),
    index("custom_submissions_public_idx").on(t.visibility, t.moderationStatus, t.createdAt),
    index("custom_submissions_created_idx").on(t.createdAt),
  ],
);

// Paid photo transcriptions awaiting user review/confirmation and translation.
export const customPhotoDrafts = pgTable(
  "custom_photo_drafts",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    translationPaid: boolean("translation_paid").notNull().default(true),
    status: text("status").notNull().default("draft"), // draft|pending
    leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("custom_photo_drafts_user_idx").on(t.userId),
    index("custom_photo_drafts_status_idx").on(t.status),
  ],
);

// Reactions on public custom submissions: one row per user per submission.
export const submissionReactions = pgTable(
  "submission_reactions",
  {
    submissionId: uuid("submission_id")
      .notNull()
      .references(() => customSubmissions.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    reaction: text("reaction").notNull(), // like|dislike
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.submissionId, t.userId] }),
    index("submission_reactions_user_idx").on(t.userId),
  ],
);

// Reports against public submissions: one report per reporter per submission.
export const submissionReports = pgTable(
  "submission_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    submissionId: uuid("submission_id")
      .notNull()
      .references(() => customSubmissions.id, { onDelete: "cascade" }),
    reporterId: text("reporter_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(), // spam|inappropriate|off_topic|harassment|copyright|other
    details: text("details"),
    status: text("status").notNull().default("open"), // open|dismissed|resolved
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolvedBy: text("resolved_by").references(() => authUsers.id, { onDelete: "set null" }),
  },
  (t) => [
    uniqueIndex("submission_reports_reporter_uq").on(t.submissionId, t.reporterId),
    index("submission_reports_status_idx").on(t.status),
    index("submission_reports_submission_idx").on(t.submissionId),
  ],
);

// In-app notifications for likes, moderation removal and resolved reports.
export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    actorId: text("actor_id").references(() => authUsers.id, { onDelete: "set null" }),
    type: text("type").notNull(), // like|submission_removed|report_resolved
    submissionId: uuid("submission_id").references(() => customSubmissions.id, {
      onDelete: "cascade",
    }),
    reportId: uuid("report_id").references(() => submissionReports.id, {
      onDelete: "cascade",
    }),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("notifications_user_idx").on(t.userId, t.readAt),
    index("notifications_user_created_idx").on(t.userId, t.createdAt),
    uniqueIndex("notifications_like_uq").on(t.userId, t.actorId, t.submissionId, t.type),
  ],
);
