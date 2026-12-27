import { segmentVocabularyLine } from "./policy";

export type VocabularyLineGroup =
  | { type: "text"; text: string }
  | {
      type: "word";
      text: string;
      wordKey: string;
      prefix: string;
      suffix: string;
    };

/**
 * Group each annotated word with the surrounding whitespace and punctuation
 * up to the next annotated word. Rendering groups as adjacent inline spans
 * gives every gap in the line a word hit target without changing the text.
 */
export function groupVocabularyLine(
  line: string,
  vocabKeys: ReadonlySet<string>,
): VocabularyLineGroup[] {
  const groups: VocabularyLineGroup[] = [];
  let leadingText = "";

  for (const segment of segmentVocabularyLine(line)) {
    if (segment.type === "word" && vocabKeys.has(segment.wordKey)) {
      groups.push({
        type: "word",
        text: segment.text,
        wordKey: segment.wordKey,
        prefix: leadingText,
        suffix: "",
      });
      leadingText = "";
      continue;
    }

    if (groups.length === 0) {
      leadingText += segment.text;
      continue;
    }

    const last = groups[groups.length - 1];
    if (last.type === "word") last.suffix += segment.text;
  }

  if (leadingText) groups.push({ type: "text", text: leadingText });
  return groups;
}
