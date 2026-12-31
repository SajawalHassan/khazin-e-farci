"use client";

import { useState, type MouseEvent } from "react";
import { t, type Locale } from "@/lib/i18n";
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
  poemId: number | string;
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

function isInteractiveCoupletTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest("button, a, input, textarea, select, [data-vocab-unit], [data-vocab-key]"));
}

/**
 * Renders the canonical poem blocks as couplets with inline translations,
 * annotations as marginal notes, and vocabulary-backed words when available.
 * Couplets with a Persian summary expand downward on click to reveal it (or
 * its English translation when available).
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
  const [expandedSummaries, setExpandedSummaries] = useState<Set<string>>(() => new Set());
  let coupletOrdinal = 0;
  const vocabKeys = vocabulary ? new Set(vocabulary.map((word) => word.wordKey)) : null;
  const savedCouplets = new Set(savedCoupletKeys);

  function toggleSummary(key: string) {
    setExpandedSummaries((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function handleCoupletClick(event: MouseEvent<HTMLDivElement>, key: string) {
    if (isInteractiveCoupletTarget(event.target)) return;
    if (window.getSelection()?.toString()) return;
    toggleSummary(key);
  }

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
          const summaryFa = isCouplet ? unit.summaryFa : null;
          const summaryEn = translated?.summary ?? null;
          const explanation = translated?.explanation ?? null;
          const hasSummary = Boolean(summaryFa);
          const hasExplanation = Boolean(explanation);
          const hasCoupletContent = hasSummary || hasExplanation;
          const usesExplanationLabel = !hasSummary && hasExplanation;
          const isExpanded = hasCoupletContent && expandedSummaries.has(unit.key);
          const summaryId = `couplet-summary-${poemId}-${unit.key}`;
          const showEnglishSummary = locale === "en" && Boolean(summaryEn);
          let numberLabel: string | undefined;
          if (isCouplet) {
            coupletOrdinal += 1;
            numberLabel = localizeDigits(coupletOrdinal, locale);
          }
          return (
            <div
              key={unit.key}
              className={`${isCouplet ? "poem-unit poem-couplet" : "poem-unit poem-lines-unit"}${hasCoupletContent ? " has-summary" : ""}${isExpanded ? " summary-open" : ""}`}
              data-number={numberLabel}
              onClick={hasCoupletContent ? (event) => handleCoupletClick(event, unit.key) : undefined}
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
                  {signedIn && typeof poemId === "number" ? (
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
              {hasCoupletContent ? (
                <button
                  type="button"
                  className="couplet-summary-toggle"
                  aria-expanded={isExpanded}
                  aria-controls={summaryId}
                  aria-label={
                    isExpanded
                      ? t(locale, usesExplanationLabel ? "hideCoupletExplanation" : "hideCoupletSummary")
                      : t(locale, usesExplanationLabel ? "showCoupletExplanation" : "showCoupletSummary")
                  }
                  onClick={(event) => {
                    event.stopPropagation();
                    toggleSummary(unit.key);
                  }}
                >
                  <span className="couplet-summary-toggle-motif" aria-hidden="true" />
                  <span>{t(locale, usesExplanationLabel ? "coupletExplanation" : "coupletSummary")}</span>
                </button>
              ) : null}
              {hasSummary && isExpanded ? (
                showEnglishSummary && summaryEn ? (
                  <div id={summaryId} className="couplet-summary translatable" dir="ltr" lang="en">
                    <p className="couplet-summary-text">{summaryEn}</p>
                    <p className="couplet-summary-note">
                      {t(locale, "machineTranslationLabel")} · {t(locale, "coupletSummaryFromGanjoor")}
                    </p>
                  </div>
                ) : (
                  <div id={summaryId} className="couplet-summary">
                    <p className="couplet-summary-text couplet-summary-text-fa" dir="rtl" lang="fa">
                      {summaryFa}
                    </p>
                    <p className="couplet-summary-note">
                      {locale === "en"
                        ? t(locale, "coupletSummaryOriginalFa")
                        : t(locale, "coupletSummaryMachineNote")}
                    </p>
                  </div>
                )
              ) : null}
              {hasExplanation && isExpanded ? (
                <div
                  id={hasSummary ? undefined : summaryId}
                  className="couplet-summary couplet-explanation translatable"
                  dir="ltr"
                  lang="en"
                >
                  <p className="couplet-summary-text">{explanation}</p>
                  <p className="couplet-summary-note">{t(locale, "machineTranslationLabel")}</p>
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
