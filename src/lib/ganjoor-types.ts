import { z } from "zod";

export const PoetSchema = z.object({
  Id: z.number().int(),
  Name: z.string(),
  Nickname: z.string().nullable().optional(),
  Description: z.string().nullable().optional(),
  FullUrl: z.string(),
  ImageUrl: z.string().nullable().optional(),
  BirthYearInLHijri: z.number().int().nullable().optional(),
  ValidBirthDate: z.boolean().nullable().optional(),
  DeathYearInLHijri: z.number().int().nullable().optional(),
  ValidDeathDate: z.boolean().nullable().optional(),
  BirthPlace: z.string().nullable().optional(),
  DeathPlace: z.string().nullable().optional(),
  BirthLocationId: z.number().int().nullable().optional(),
  DeathLocationId: z.number().int().nullable().optional(),
  PinOrder: z.number().int().nullable().optional(),
});
export type PoetJson = z.infer<typeof PoetSchema>;

export const CatRefSchema = z.object({
  Id: z.number().int(),
  Title: z.string(),
  FullUrl: z.string(),
});
export const PoemRefSchema = z.object({
  Id: z.number().int(),
  Title: z.string(),
  FullUrl: z.string(),
});

export const CategorySchema = z.object({
  Id: z.number().int(),
  PoetId: z.number().int(),
  ParentId: z.number().int().nullable().optional(),
  Title: z.string(),
  FullUrl: z.string(),
  Description: z.string().nullable().optional(),
  DescriptionHtml: z.string().nullable().optional(),
  CatType: z.string().nullable().optional(),
  TableOfContentsStyle: z.string().nullable().optional(),
  MixedModeOrder: z.number().int().nullable().optional(),
  ChildCats: z.array(CatRefSchema).default([]),
  Poems: z.array(PoemRefSchema).default([]),
});
export type CategoryJson = z.infer<typeof CategorySchema>;

export const VerseSchema = z.object({
  VOrder: z.number().int(),
  Position: z.string(),
  Text: z.string(),
  CoupletIndex: z.number().int().nullable().optional(),
  SectionIndex1: z.number().int().nullable().optional(),
  CoupletSummary: z.string().nullable().optional(),
});

export const SectionSchema = z.object({
  Index: z.number().int(),
  Number: z.number().int().nullable().optional(),
  SectionType: z.string().nullable().optional(),
  VerseType: z.string().nullable().optional(),
  RhymeLetters: z.string().nullable().optional(),
  PlainText: z.string().nullable().optional(),
  HtmlText: z.string().nullable().optional(),
  PoemFormat: z.string().nullable().optional(),
  CoupletsCount: z.number().int().nullable().optional(),
});

export const PoemSchema = z.object({
  Id: z.number().int(),
  CatId: z.number().int(),
  Title: z.string(),
  FullTitle: z.string().nullable().optional(),
  FullUrl: z.string(),
  RhymeLetters: z.string().nullable().optional(),
  SourceName: z.string().nullable().optional(),
  SourceUrlSlug: z.string().nullable().optional(),
  PoemSummary: z.string().nullable().optional(),
  Metre: z.object({ Id: z.number().int().optional(), Rhythm: z.string().nullable().optional() }).nullable().optional(),
  Sections: z.array(SectionSchema).default([]),
  Verses: z.array(VerseSchema).default([]),
});
export type PoemJson = z.infer<typeof PoemSchema>;

export const ManifestSchema = z.object({
  SchemaVersion: z.number().int().optional(),
  GeneratedAtUtc: z.string().optional(),
  PoetsCount: z.number().int().optional(),
  PoemsCount: z.number().int().optional(),
  Poets: z.array(z.object({ Id: z.number().int(), Nickname: z.string().nullable().optional(), FullUrl: z.string() })),
});
export type ManifestJson = z.infer<typeof ManifestSchema>;
