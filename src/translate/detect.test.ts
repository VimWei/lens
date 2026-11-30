import { describe, expect, it } from "vitest";
import { MAX_CHARS, translatable } from "./detect";

describe("translatable", () => {
  it("accepts a foreign sentence", () => {
    expect(translatable("The committee postponed the vote until next week.")).toBe(true);
    expect(translatable("Il pleut depuis ce matin sur Paris.")).toBe(true);
  });

  it("skips single words, short phrases and Chinese", () => {
    expect(translatable("ubiquitous")).toBe(false);
    expect(translatable("take off")).toBe(false);
    expect(translatable("这句话本来就是中文，不需要翻译。")).toBe(false);
    expect(translatable("  ")).toBe(false);
  });

  it("skips text too long to send in one go", () => {
    const long = "word ".repeat(MAX_CHARS / 4);
    expect(translatable(long)).toBe(false);
  });
});
