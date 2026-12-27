import { describe, expect, it } from "vitest";
import { groupVocabularyLine } from "@/lib/vocab/render";

function renderText(line: string, vocabKeys: ReadonlySet<string>): string {
  return groupVocabularyLine(line, vocabKeys)
    .map((group) =>
      group.type === "text" ? group.text : `${group.prefix}${group.text}${group.suffix}`,
    )
    .join("");
}

describe("poem vocabulary line grouping", () => {
  it("attaches whitespace and punctuation to adjacent word groups without changing text", () => {
    const line = "چون عهده نمی‌شود کسی فردا را";
    const keys = new Set(["چون", "عهده", "نمی‌شود", "کسی", "فردا", "را"]);
    const groups = groupVocabularyLine(line, keys);

    expect(renderText(line, keys)).toBe(line);
    expect(groups.filter((group) => group.type === "word")).toHaveLength(6);
    expect(groups[0]).toMatchObject({
      type: "word",
      wordKey: "چون",
      prefix: "",
      suffix: " ",
    });
    expect(groups[5]).toMatchObject({
      type: "word",
      wordKey: "را",
      prefix: "",
      suffix: "",
    });
  });

  it("keeps leading, trailing and internal punctuation in contiguous word groups", () => {
    const line = "«دل»، و جان.";
    const keys = new Set(["دل", "و", "جان"]);
    const groups = groupVocabularyLine(line, keys);

    expect(renderText(line, keys)).toBe(line);
    expect(groups).toEqual([
      { type: "word", text: "دل", wordKey: "دل", prefix: "«", suffix: "»، " },
      { type: "word", text: "و", wordKey: "و", prefix: "", suffix: " " },
      { type: "word", text: "جان", wordKey: "جان", prefix: "", suffix: "." },
    ]);
  });

  it("keeps unannotated words in a group so no gap opens between annotated words", () => {
    const line = "دل و جان";
    const keys = new Set(["دل", "جان"]);
    const groups = groupVocabularyLine(line, keys);

    expect(renderText(line, keys)).toBe(line);
    expect(groups).toEqual([
      { type: "word", text: "دل", wordKey: "دل", prefix: "", suffix: " و " },
      { type: "word", text: "جان", wordKey: "جان", prefix: "", suffix: "" },
    ]);
  });

  it("returns plain text when the line has no annotated words", () => {
    expect(groupVocabularyLine("Construction 123", new Set(["دل"]))).toEqual([
      { type: "text", text: "Construction 123" },
    ]);
  });
});
