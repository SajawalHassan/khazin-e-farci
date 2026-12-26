import { describe, expect, it } from "vitest";
import { directoryAnchor, groupPoetsByInitial, persianInitial } from "@/lib/directory";

describe("poets directory grouping", () => {
  it("normalizes Arabic letter variants", () => {
    expect(persianInitial("آتش", null)).toBe("ا");
    expect(persianInitial("أحمد", null)).toBe("ا");
    expect(persianInitial("علي", null)).toBe("ع");
    expect(persianInitial("كريم", null)).toBe("ک");
    expect(persianInitial("يوسف", null)).toBe("ی");
    expect(persianInitial("وفا", null)).toBe("و");
    expect(persianInitial("ة", null)).toBe("ه");
  });

  it("strips diacritics and prefers the nickname", () => {
    expect(persianInitial("مُحَمَّد", null)).toBe("م");
    expect(persianInitial("حافظ شیرازی", "خواجه حافظ")).toBe("خ");
    expect(persianInitial("نامعلوم", "   ")).toBe("ن");
    expect(persianInitial("", null)).toBe("؟");
  });

  it("builds stable code-point anchors", () => {
    expect(directoryAnchor("ا")).toBe("letter-627");
    expect(directoryAnchor("ژ")).toBe("letter-698");
    expect(directoryAnchor("؟")).toBe("letter-61f");
  });

  it("groups and orders letters by Persian collation without mutating input", () => {
    const poets = [
      { id: 1, nameFa: "بیدل", nicknameFa: null },
      { id: 2, nameFa: "حافظ", nicknameFa: null },
      { id: 3, nameFa: "آتش", nicknameFa: null },
      { id: 4, nameFa: "پروین اعتصامی", nicknameFa: "پروین" },
      { id: 5, nameFa: "أحمد", nicknameFa: null },
    ];
    const groups = groupPoetsByInitial(poets);
    expect(groups.map((g) => g.letter)).toEqual(["ا", "ب", "پ", "ح"]);
    expect(groups[0].poets.map((p) => p.id)).toEqual([3, 5]);
    expect(groups[1].poets.map((p) => p.id)).toEqual([1]);
    expect(groups[2].poets.map((p) => p.id)).toEqual([4]);
    expect(groups[3].poets.map((p) => p.id)).toEqual([2]);
    expect(poets[0].id).toBe(1);
  });
});
