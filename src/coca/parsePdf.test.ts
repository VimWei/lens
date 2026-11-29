import { describe, expect, it } from "vitest";
import { itemsToLines, parseCocaPages } from "./parsePdf";

describe("itemsToLines", () => {
  it("breaks lines only where pdf.js marks an end of line, so a raised • stays on its line", () => {
    const items = [
      { str: "think", hasEOL: false },
      { str: "•", hasEOL: false },
      { str: ", so, because,", hasEOL: true },
      { str: "", hasEOL: true },
      { str: "3872477 | 0.96", hasEOL: false },
    ];
    expect(itemsToLines(items)).toEqual(["think•, so, because,", "", "3872477 | 0.96"]);
  });
});

// 每页开头是页码；第一页（封面、说明）不读
const COVER = ["Frequency dictionary", "1 the a"];
const PAGE = [
  "3",
  "1 it p",
  "think•, so, because, •seem",
  "● the aforementioned, he || the situation,",
  "the problem",
  "3872477 | 0.96",
  "2 I p",
  "adj sure, afraid, sorry verb •think, know noun state- of-the-art",
  "1,234 | o.9O",
  "3 run v",
  "1,000 | 0.93 S F",
  "stray text after the frequency line",
  "99 skipped n",
];

describe("parseCocaPages", () => {
  const out = parseCocaPages([COVER, PAGE]);

  it("reads entries in rank order and ignores headwords whose rank is out of sequence", () => {
    expect(out.map((e) => [e.rank, e.lemma, e.pos])).toEqual([
      [1, "it", "p"],
      [2, "I", "p"],
      [3, "run", "v"],
    ]);
  });

  it("splits synonyms at ● into || groups and keeps ungrouped collocates under all", () => {
    expect(out[0]).toEqual({
      rank: 1,
      lemma: "it",
      pos: "p",
      freq: 3872477,
      disp: 0.96,
      register: "",
      synonyms: ["the aforementioned, he", "the situation, the problem"],
      collocates: { all: "think•, so, because, •seem" },
    });
  });

  it("groups collocates by part of speech and rejoins words broken at a hyphen", () => {
    expect(out[1].collocates).toEqual({ adj: "sure, afraid, sorry", verb: "•think, know", noun: "state-of-the-art" });
    expect(out[1].synonyms).toEqual([]);
  });

  it("reads OCR-ish dispersion digits and register letters", () => {
    expect(out[1]).toMatchObject({ freq: 1234, disp: 0.9 });
    expect(out[2]).toMatchObject({ freq: 1000, disp: 0.93, register: "S F", collocates: { all: "" } });
  });
});
