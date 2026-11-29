import { describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

import { importCocaPdf, type CocaPdfDeps } from "./importCocaPdf";
import type { CocaEntry } from "./parsePdf";

/** n 个词条的页：第一页是说明，之后每页一条 */
function fakeDeps(n: number) {
  const pages = [["Frequency dictionary"], ...Array.from({ length: n }, (_, i) => [`${i + 2}`, `${i + 1} w${i} n`, "adj big", "100 | 0.90"])];
  const saved: CocaEntry[][] = [];
  const destroy = vi.fn();
  const deps: CocaPdfDeps = {
    read: async () => new Uint8Array([1]),
    load: async () => ({ numPages: pages.length, destroy }),
    lines: async (_doc, page) => pages[page - 1],
    save: async (entries) => {
      saved.push(entries);
      return { loaded: true, entries: entries.length };
    },
  };
  return { deps, saved, destroy };
}

describe("importCocaPdf", () => {
  it("parses every page and saves the entries", async () => {
    const { deps, saved, destroy } = fakeDeps(1000);
    const progress = vi.fn();
    const st = await importCocaPdf("a.pdf", progress, deps);
    expect(st.entries).toBe(1000);
    expect(saved[0][999]).toMatchObject({ rank: 1000, lemma: "w999", collocates: { adj: "big" } });
    expect(progress).toHaveBeenLastCalledWith(1001, 1001);
    expect(destroy).toHaveBeenCalled();
  });

  it("says which PDF it needs when it finds too few entries, and saves nothing", async () => {
    const { deps, saved, destroy } = fakeDeps(3);
    await expect(importCocaPdf("a.pdf", () => {}, deps)).rejects.toThrow(/只认出 3 条.*A Frequency Dictionary of Contemporary American English/);
    expect(saved).toEqual([]);
    expect(destroy).toHaveBeenCalled();
  });
});
