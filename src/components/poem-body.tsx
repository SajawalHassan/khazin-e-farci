import type { Locale } from "@/lib/i18n";
import { localizeDigits } from "@/lib/display";
import type { StoredTranslationBody } from "@/lib/translations/schema";
import type { CanonicalPoem } from "@/lib/translations/units";
import { segmentPersianLine } from "@/lib/vocab/normalize";
import type { VocabularyWordView } from "@/lib/vocab/schema";

type Props = {
  blocks: CanonicalPoem["blocks"];
  translationBody: StoredTranslationBody | null;
  sections: Array<{ plainTextFa: string | null }>;
  locale: Locale;
  vocabulary: VocabularyWordView[] | null;
};

function renderLine(line: string, vocabKeys: Set<string> | null) {
  if (!vocabKeys) return line;
  return segmentPersianLine(line).map((segment, index) => {
    if (segment.type === "text") return segment.text;
    if (!vocabKeys.has(segment.wordKey)) return segment.text;
    return (
      <button
        key={`${segment.wordKey}-${index}`}
        type="button"
        className="vocab-word"
        data-vocab-key={segment.wordKey}
        aria-haspopup="dialog"
        aria-expanded="false"
      >
        {segment.text}
      </button>
    );
  });
}

/**
 * Renders the canonical poem blocks as couplets with inline translations,
 * annotations as marginal notes, and vocabulary-backed words when available.
 */
export function PoemBody({ blocks, translationBody, sections, locale, vocabulary }: Props) {
  let coupletOrdinal = 0;
  const vocabKeys = vocabulary ? new Set(vocabulary.map((word) => word.wordKey)) : null;
  return (
    <div className="prose-poem" dir="rtl" lang="fa">
      {blocks.length > 0 ? (
        blocks.map((block) => {
          if (block.type === "annotation") {
            return (
              <p key={block.annotation.key} className="poem-annotation" role="note">
                {block.annotation.text}
              </p>
            );
          }
          const unit = block.unit;
          const translated = translationBody?.units[unit.key];
          const isCouplet = unit.renderType === "couplet";
          let numberLabel: string | undefined;
          if (isCouplet) {
            coupletOrdinal += 1;
            numberLabel = localizeDigits(coupletOrdinal, locale);
          }
          return (
            <div
              key={unit.key}
              className={isCouplet ? "poem-unit poem-couplet" : "poem-unit poem-lines-unit"}
              data-number={numberLabel}
            >
              {isCouplet ? (
                <div className="couplet">
                  {unit.lines.map((line, i) => (
                    <div key={i} className={i === 0 ? "misra misra-1" : "misra misra-2"}>
                      {renderLine(line, vocabKeys)}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="poem-lines">
                  {unit.lines.map((line, i) => (
                    <p key={i}>{renderLine(line, vocabKeys)}</p>
                  ))}
                </div>
              )}
              {translated ? (
                <div className="translation-lines translatable" dir="ltr" lang="en">
                  {translated.lines.map((line, i) => (
                    <p key={i}>{line}</p>
                  ))}
                </div>
              ) : null}
            </div>
          );
        })
      ) : (
        <pre className="poem-fallback">
          {sections
            .map((s) => s.plainTextFa)
            .filter(Boolean)
            .join("\n\n")}
        </pre>
      )}
    </div>
  );
}
