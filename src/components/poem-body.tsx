import type { Locale } from "@/lib/i18n";
import { localizeDigits } from "@/lib/display";
import type { StoredTranslationBody } from "@/lib/translations/schema";
import type { CanonicalPoem } from "@/lib/translations/units";
import { groupVocabularyLine } from "@/lib/vocab/render";
import type { VocabularyWordView } from "@/lib/vocab/schema";
import { CoupletSaveButton } from "./couplet-save-button";

type Props = {
  blocks: CanonicalPoem["blocks"];
  translationBody: StoredTranslationBody | null;
  sections: Array<{ plainTextFa: string | null }>;
  locale: Locale;
  vocabulary: VocabularyWordView[] | null;
  poemId: number;
  signedIn: boolean;
  savedCoupletKeys: string[];
  signInHref: string;
};

function renderLine(line: string, vocabKeys: Set<string> | null) {
  if (!vocabKeys) return line;
  return groupVocabularyLine(line, vocabKeys).map((group, index) => {
    if (group.type === "text") return group.text;
    return (
      <span
        key={`${group.wordKey}-${index}`}
        className="vocab-unit"
        data-vocab-unit={group.wordKey}
      >
        {group.prefix}
        <button
          type="button"
          className="vocab-word"
          data-vocab-key={group.wordKey}
          aria-haspopup="dialog"
          aria-expanded="false"
        >
          {group.text}
        </button>
        {group.suffix}
      </span>
    );
  });
}

/**
 * Renders the canonical poem blocks as couplets with inline translations,
 * annotations as marginal notes, and vocabulary-backed words when available.
 */
export function PoemBody({
  blocks,
  translationBody,
  sections,
  locale,
  vocabulary,
  poemId,
  signedIn,
  savedCoupletKeys,
  signInHref,
}: Props) {
  let coupletOrdinal = 0;
  const vocabKeys = vocabulary ? new Set(vocabulary.map((word) => word.wordKey)) : null;
  const savedCouplets = new Set(savedCoupletKeys);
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
                <>
                  <div className="couplet">
                    {unit.lines.map((line, i) => (
                      <div key={i} className={i === 0 ? "misra misra-1" : "misra misra-2"}>
                        {renderLine(line, vocabKeys)}
                      </div>
                    ))}
                  </div>
                  {signedIn ? (
                    <CoupletSaveButton
                      lang={locale}
                      poemId={poemId}
                      coupletKey={unit.key}
                      initialSaved={savedCouplets.has(unit.key)}
                      signInHref={signInHref}
                    />
                  ) : null}
                </>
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
