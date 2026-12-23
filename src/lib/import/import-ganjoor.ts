import fs from "node:fs/promises";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  categories,
  ingestSnapshots,
  poemSections,
  poems,
  poetCenturies,
  poets,
  sourceCredits,
  verses,
} from "@/lib/db/schema";
import { CategorySchema, ManifestSchema, PoetSchema, PoemSchema } from "@/lib/ganjoor-types";
import { centuryFromYear, poetSlugFromFullUrl, slugFromFullUrl } from "@/lib/text";

type ImportOptions = {
  dataDir: string;
  sourceRepo?: string;
  sourceCommitSha?: string;
  limitPoems?: number;
};

function cleanText(value: string | null | undefined): string | null | undefined {
  if (value == null) return value;
  // Postgres UTF8 text columns reject null bytes.
  return value.includes("\u0000") ? value.replaceAll("\u0000", "") : value;
}

function cleanRequiredText(value: string): string {
  return cleanText(value) ?? "";
}

async function readJson<T>(file: string): Promise<T> {
  const raw = await fs.readFile(file, "utf8");
  return JSON.parse(raw) as T;
}

async function* walk(dir: string): AsyncGenerator<string> {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else if (e.isFile()) yield p;
  }
}

export async function importGanjoor(options: ImportOptions) {
  const dataDir = path.resolve(options.dataDir);
  const sourceRepo = options.sourceRepo ?? "https://github.com/ganjoor/ganjoor-data";
  const manifest = ManifestSchema.parse(await readJson(path.join(dataDir, "manifest.json")));

  const snapshot = await db
    .insert(ingestSnapshots)
    .values({
      sourceRepo,
      sourceCommitSha: options.sourceCommitSha ?? "local",
      schemaVersion: manifest.SchemaVersion ?? null,
      generatedAtUtc: manifest.GeneratedAtUtc ? new Date(manifest.GeneratedAtUtc) : null,
      poetsCount: manifest.PoetsCount ?? null,
      poemsCount: manifest.PoemsCount ?? null,
    })
    .returning();

  // clear existing content for deterministic local import
  await db.delete(sourceCredits);
  await db.delete(verses);
  await db.delete(poemSections);
  await db.delete(poems);
  await db.delete(categories);
  await db.delete(poetCenturies);
  await db.delete(poets);

  await db.insert(sourceCredits).values([
    {
      scope: "dataset",
      refId: "ganjoor-data",
      label: "Ganjoor poetry dataset",
      url: "https://github.com/ganjoor/ganjoor-data",
      license: "CC BY-NC-SA 4.0",
      requiredText:
        "Poetry data from Ganjoor (ganjoor.net) / ganjoor-data, used under CC BY-NC-SA 4.0. Non-commercial adaptation with attribution.",
    },
  ]);

  const poetsDir = path.join(dataDir, "poets");
  const poetFiles: string[] = [];
  const catFiles: string[] = [];
  const poemFiles: string[] = [];

  for await (const file of walk(poetsDir)) {
    if (file.endsWith(`${path.sep}poet.json`)) poetFiles.push(file);
    else if (file.endsWith(`${path.sep}_cat.json`)) catFiles.push(file);
    else if (file.endsWith(".json")) poemFiles.push(file);
  }

  // Poets
  for (const file of poetFiles) {
    const p = PoetSchema.parse(await readJson(file));
    await db.insert(poets).values({
      id: p.Id,
      slug: poetSlugFromFullUrl(p.FullUrl),
      fullUrl: p.FullUrl,
      nameFa: cleanRequiredText(p.Name),
      nicknameFa: cleanText(p.Nickname) ?? null,
      descriptionFa: cleanText(p.Description) ?? null,
      imageUrl: cleanText(p.ImageUrl) ?? null,
      birthYearLHijri: p.BirthYearInLHijri ?? null,
      validBirthDate: p.ValidBirthDate ?? false,
      deathYearLHijri: p.DeathYearInLHijri ?? null,
      validDeathDate: p.ValidDeathDate ?? false,
      birthPlace: cleanText(p.BirthPlace) ?? null,
      deathPlace: cleanText(p.DeathPlace) ?? null,
      birthLocationId: p.BirthLocationId ?? null,
      deathLocationId: p.DeathLocationId ?? null,
      pinOrder: p.PinOrder ?? null,
    });
    const century = centuryFromYear(p.DeathYearInLHijri ?? p.BirthYearInLHijri, p.ValidDeathDate ?? p.ValidBirthDate);
    if (century !== null) {
      await db.insert(poetCenturies).values({ poetId: p.Id, centuryAh: century, source: "known_date" }).onConflictDoNothing();
    }
  }

  // Categories (parent may reference later; keep nullable FK-like by not enforcing DB FK for parent)
  // We insert in two passes to be safe.
  const parsedCats = [] as ReturnType<typeof CategorySchema.parse>[];
  for (const file of catFiles) {
    parsedCats.push(CategorySchema.parse(await readJson(file)));
  }
  parsedCats.sort((a, b) => a.Id - b.Id);
  for (const c of parsedCats) {
    await db.insert(categories).values({
      id: c.Id,
      poetId: c.PoetId,
      parentId: c.ParentId ?? null,
      slug: slugFromFullUrl(c.FullUrl),
      fullUrl: c.FullUrl,
      titleFa: cleanRequiredText(c.Title),
      descriptionFa: cleanText(c.Description) ?? null,
      descriptionHtml: cleanText(c.DescriptionHtml) ?? null,
      catType: cleanText(c.CatType) ?? null,
      tocStyle: c.TableOfContentsStyle ?? null,
      orderIndex: c.MixedModeOrder ?? 0,
    }).onConflictDoNothing();
  }

  // Build poet slug map for fast lookup.
  const poetRows = await db.select({ id: poets.id, slug: poets.slug }).from(poets);
  const poetIdBySlug = new Map(poetRows.map((r) => [r.slug, r.id]));

  // Poems
  let poemCount = 0;
  for (const file of poemFiles) {
    if (options.limitPoems && poemCount >= options.limitPoems) break;
    const p = PoemSchema.parse(await readJson(file));
    const poetSlug = poetSlugFromFullUrl(p.FullUrl);
    const poetId = poetIdBySlug.get(poetSlug);
    if (!poetId) continue;
    await db.insert(poems).values({
      id: p.Id,
      catId: p.CatId,
      poetId,
      slug: slugFromFullUrl(p.FullUrl),
      fullUrl: p.FullUrl,
      titleFa: cleanRequiredText(p.Title),
      fullTitleFa: cleanText(p.FullTitle) ?? null,
      sourceName: cleanText(p.SourceName) ?? null,
      sourceUrlSlug: cleanText(p.SourceUrlSlug) ?? null,
      poemSummaryFa: cleanText(p.PoemSummary) ?? null,
      rhymeLetters: cleanText(p.RhymeLetters) ?? null,
      metre: cleanText(p.Metre?.Rhythm) ?? null,
      format: cleanText(p.Sections?.[0]?.PoemFormat) ?? null,
      orderIndex: 0,
      coupletsCount: p.Sections?.[0]?.CoupletsCount ?? null,
    }).onConflictDoNothing();

    if (p.Sections?.length) {
      await db.insert(poemSections).values(
        p.Sections.map((s) => ({
          poemId: p.Id,
          sectionIndex: s.Index,
          number: s.Number ?? null,
          sectionType: cleanText(s.SectionType) ?? null,
          verseType: cleanText(s.VerseType) ?? null,
          rhymeLetters: cleanText(s.RhymeLetters) ?? null,
          plainTextFa: cleanText(s.PlainText) ?? null,
          coupletsCount: s.CoupletsCount ?? null,
        })),
      ).onConflictDoNothing();
    }
    if (p.Verses?.length) {
      const chunkSize = 500;
      // Some verses (e.g. Comment/paragraph markers) may lack CoupletIndex; keep them but assign a stable fallback.
      let fallbackCouplet = -1;
      for (let i = 0; i < p.Verses.length; i += chunkSize) {
        const chunk = p.Verses.slice(i, i + chunkSize);
        await db.insert(verses).values(
          chunk.map((v) => {
            const coupletIndex = v.CoupletIndex ?? fallbackCouplet--;
            return {
              poemId: p.Id,
              sectionIndex: v.SectionIndex1 ?? 0,
              vOrder: v.VOrder,
              position: cleanRequiredText(v.Position),
              coupletIndex,
              textFa: cleanRequiredText(v.Text),
              coupletSummaryFa: cleanText(v.CoupletSummary) ?? null,
            };
          }),
        ).onConflictDoNothing();
      }
    }
    poemCount++;
    if (poemCount % 1000 === 0) console.log(`Imported poems: ${poemCount}`);
  }

  // Apply ordering from category listings (source of truth for display order).
  console.log("Applying category/poem ordering...");
  for (const c of parsedCats) {
    for (let i = 0; i < c.ChildCats.length; i++) {
      await db.update(categories).set({ orderIndex: i, parentId: c.Id }).where(eq(categories.id, c.ChildCats[i].Id));
    }
    for (let i = 0; i < c.Poems.length; i++) {
      await db.update(poems).set({ orderIndex: i, catId: c.Id }).where(eq(poems.id, c.Poems[i].Id));
    }
  }

  // basic counts
  const [{ count: poetCount }] = await db.execute(sql`select count(*)::int as count from poets`) as unknown as [{ count: number }];
  const [{ count: catCount }] = await db.execute(sql`select count(*)::int as count from categories`) as unknown as [{ count: number }];
  const [{ count: poemDbCount }] = await db.execute(sql`select count(*)::int as count from poems`) as unknown as [{ count: number }];

  console.log("Import complete", { snapshot: snapshot[0]?.id, poetCount, catCount, poemDbCount });
  return { snapshotId: snapshot[0]?.id, poetCount, catCount, poemCount: poemDbCount };
}
