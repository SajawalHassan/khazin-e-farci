import "./load-env";
import { conn } from "@/lib/db/client";
import { generateTranslationWithFallback } from "@/lib/translations/gemini";
import { buildCanonicalPoem, type VerseRow } from "@/lib/translations/units";
import {
  getDictionaryMethodologyHash,
  getVocabularyMethodologyHash,
  VOCAB_LOCALE,
  VOCAB_PROMPT_VERSION,
  VOCAB_PROVIDER,
} from "@/lib/vocab/config";
import { extractPoemVocabulary } from "@/lib/vocab/extract";
import { isValidRomanUrdu } from "@/lib/vocab/roman-urdu";
import {
  buildRomanUrduBackfillPrompt,
  validateRomanUrduBackfillResponse,
  VOCABULARY_ROMAN_URDU_JSON_SCHEMA,
  type RomanUrduBackfillInput,
} from "@/lib/vocab/roman-urdu-backfill";
import { VocabularyRomanUrduResponseSchema } from "@/lib/vocab/schema";
import { validateStoredPoemVocabulary } from "@/lib/vocab/validate";

type DictionaryContentRow = {
  wordKey: string;
  romanUrdu: string;
  enEquivalent: string;
  definition: string;
  pos: string[];
};

type ReadyPoemVocabularyRow = {
  poemId: number;
  sourceHash: string | null;
  methodologyHash: string | null;
  bodyJson: unknown;
};

type PreparedPoem = {
  poemId: number;
  wordKeys: string[];
};

const BATCH_SIZE = 50;
const PERSIAN_SCRIPT = /[\u0600-\u06FF]/;

function parseLimit(): number | null {
  const arg = process.argv.find((value) => value.startsWith("--limit="));
  if (!arg) return null;
  const limit = Number(arg.slice("--limit=".length));
  if (!Number.isInteger(limit) || limit <= 0) {
    throw new Error("--limit must be a positive integer");
  }
  return limit;
}

async function countMissingRomanUrdu(): Promise<number> {
  const [row] = await conn<{ count: number }[]>`
    select count(*)::int as count
    from global_dictionary
    where status = 'ready' and is_active and btrim(roman_urdu) = ''
  `;
  return row.count;
}

function isValidDictionaryContent(row: DictionaryContentRow): boolean {
  return (
    row.enEquivalent.trim().length > 0 &&
    row.definition.trim().length > 0 &&
    Array.isArray(row.pos) &&
    row.pos.length > 0 &&
    !PERSIAN_SCRIPT.test(row.enEquivalent) &&
    !PERSIAN_SCRIPT.test(row.definition) &&
    isValidRomanUrdu(row.romanUrdu)
  );
}

async function loadValidDictionaryKeys(): Promise<Set<string>> {
  const rows = await conn<DictionaryContentRow[]>`
    select word_key as "wordKey",
           roman_urdu as "romanUrdu",
           en_equivalent as "enEquivalent",
           definition,
           pos
    from global_dictionary
    where status = 'ready' and is_active
    order by word_key
  `;
  const invalid = rows.filter((row) => !isValidDictionaryContent(row));
  if (invalid.length > 0) {
    const sample = invalid.slice(0, 10).map((row) => row.wordKey).join(", ");
    throw new Error(
      `Cannot promote dictionary: ${invalid.length} ready active entries are incomplete or missing valid Roman Urdu (e.g. ${sample})`,
    );
  }
  return new Set(rows.map((row) => row.wordKey));
}

async function findPreservedPoems(validDictionaryKeys: ReadonlySet<string>): Promise<PreparedPoem[]> {
  const rows = await conn<ReadyPoemVocabularyRow[]>`
    select poem_id as "poemId",
           source_hash as "sourceHash",
           methodology_hash as "methodologyHash",
           body_json as "bodyJson"
    from poem_vocabularies
    where locale = ${VOCAB_LOCALE} and status = 'ready' and is_active
    order by poem_id
  `;
  const prepared: PreparedPoem[] = [];

  for (const row of rows) {
    const extracted = await conn`
      select v_order, position, couplet_index, text_fa
      from verses
      where poem_id = ${row.poemId}
      order by v_order
    `;
    const verses: VerseRow[] = extracted.map((verse) => ({
      vOrder: Number(verse.v_order),
      position: verse.position as string | null,
      coupletIndex: Number(verse.couplet_index),
      textFa: String(verse.text_fa),
    }));
    const canonical = buildCanonicalPoem(verses, null);
    const vocab = extractPoemVocabulary(canonical);
    const wordKeys = vocab.words.map((word) => word.wordKey);
    if (!row.methodologyHash || row.sourceHash !== vocab.sourceHash) continue;
    if (!validateStoredPoemVocabulary(row.bodyJson, wordKeys, row.methodologyHash)) continue;
    if (!wordKeys.every((key) => validDictionaryKeys.has(key))) continue;

    const storedWords = await conn<{ wordKey: string }[]>`
      select word_key as "wordKey"
      from poem_vocabulary_words
      where poem_id = ${row.poemId}
    `;
    if (storedWords.length !== wordKeys.length) continue;
    const storedKeys = new Set(storedWords.map((word) => word.wordKey));
    if (!wordKeys.every((key) => storedKeys.has(key))) continue;

    prepared.push({ poemId: row.poemId, wordKeys });
  }
  return prepared;
}

async function backfillRomanUrdu(limit: number | null): Promise<void> {
  const totalMissing = await countMissingRomanUrdu();
  console.log(`[backfill] ready active entries missing Roman Urdu: ${totalMissing}`);
  let processed = 0;

  while (limit === null || processed < limit) {
    const batchLimit = limit === null ? BATCH_SIZE : Math.min(BATCH_SIZE, limit - processed);
    const rows = await conn<RomanUrduBackfillInput[]>`
      select word_key as "wordKey",
             surface_display as "surfaceDisplay",
             en_equivalent as "enEquivalent"
      from global_dictionary
      where status = 'ready' and is_active and btrim(roman_urdu) = ''
      order by word_key
      limit ${batchLimit}
    `;
    if (rows.length === 0) break;

    const prompt = buildRomanUrduBackfillPrompt(rows);
    const expectedKeys = new Set(rows.map((row) => row.wordKey));
    const result = await generateTranslationWithFallback({
      system: prompt.system,
      user: prompt.user,
      responseSchema: VocabularyRomanUrduResponseSchema,
      jsonSchema: VOCABULARY_ROMAN_URDU_JSON_SCHEMA,
      validate: (res) => validateRomanUrduBackfillResponse(res, expectedKeys),
    });

    const updated = await conn.begin(async (tx) => {
      for (const row of rows) {
        const romanUrdu = result.response.get(row.wordKey);
        if (!romanUrdu) throw new Error(`Missing validated pronunciation for ${row.wordKey}`);
        const changed = await tx`
          update global_dictionary
          set roman_urdu = ${romanUrdu},
              provider = ${VOCAB_PROVIDER},
              model_version = ${result.model},
              updated_at = now()
          where word_key = ${row.wordKey}
            and status = 'ready'
            and is_active
            and btrim(roman_urdu) = ''
          returning word_key
        `;
        if (changed.length !== 1) {
          throw new Error(`Dictionary entry ${row.wordKey} changed during Roman Urdu backfill`);
        }
      }
      return rows.length;
    });

    processed += updated;
    console.log(
      `[backfill] backfilled ${processed}/${totalMissing} pronunciations (last batch: ${updated}, model: ${result.model})`,
    );
  }
}

async function promoteMethodology(): Promise<{ dictionaryRows: number; poemRows: number; skippedPoems: number }> {
  const dictionaryHash = getDictionaryMethodologyHash();
  const vocabularyHash = getVocabularyMethodologyHash();
  const validDictionaryKeys = await loadValidDictionaryKeys();
  const preparedPoems = await findPreservedPoems(validDictionaryKeys);
  const totalReadyPoems = Number((await conn<{ count: number }[]>`
    select count(*)::int as count
    from poem_vocabularies
    where locale = ${VOCAB_LOCALE} and status = 'ready' and is_active
  `)[0].count);

  return conn.begin(async (tx) => {
    const readyDictionary = await tx<DictionaryContentRow[]>`
      select word_key as "wordKey",
             roman_urdu as "romanUrdu",
             en_equivalent as "enEquivalent",
             definition,
             pos
      from global_dictionary
      where status = 'ready' and is_active
      order by word_key
    `;
    if (readyDictionary.some((row) => !isValidDictionaryContent(row))) {
      throw new Error("Dictionary changed during promotion; aborting without changing methodology hashes");
    }

    const promotedDictionary = await tx`
      update global_dictionary
      set methodology_hash = ${dictionaryHash},
          prompt_version = ${VOCAB_PROMPT_VERSION},
          updated_at = now()
      where status = 'ready' and is_active and methodology_hash <> ${dictionaryHash}
      returning word_key
    `;

    let promotedPoems = 0;
    for (const poem of preparedPoems) {
      const updated = await tx`
        update poem_vocabularies
        set methodology_hash = ${vocabularyHash},
            body_json = jsonb_set(body_json, '{methodologyHash}', to_jsonb(${vocabularyHash}::text), false),
            prompt_version = ${VOCAB_PROMPT_VERSION},
            updated_at = now()
        where poem_id = ${poem.poemId}
          and locale = ${VOCAB_LOCALE}
          and status = 'ready'
          and is_active
          and (
            methodology_hash <> ${vocabularyHash}
            or body_json->>'methodologyHash' <> ${vocabularyHash}
          )
        returning poem_id
      `;
      promotedPoems += updated.length;
    }

    return {
      dictionaryRows: promotedDictionary.length,
      poemRows: promotedPoems,
      skippedPoems: totalReadyPoems - preparedPoems.length,
    };
  });
}

async function main() {
  const limit = parseLimit();
  await backfillRomanUrdu(limit);
  const remaining = await countMissingRomanUrdu();
  if (remaining > 0) {
    console.log(`[backfill] ${remaining} entries still need Roman Urdu; methodology hashes were left unchanged`);
    return;
  }
  const migrated = await promoteMethodology();
  console.log(
    `[backfill] promoted ${migrated.dictionaryRows} dictionary entries to the new methodology; ` +
      `migrated ${migrated.poemRows} existing poem vocabularies; left ${migrated.skippedPoems} stale vocabularies for regeneration`,
  );
}

main()
  .then(async () => {
    await conn.end({ timeout: 5 });
  })
  .catch(async (error) => {
    console.error("[backfill] failed:", error);
    await conn.end({ timeout: 5 });
    process.exit(1);
  });
