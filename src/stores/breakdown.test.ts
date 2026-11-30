import { beforeEach, describe, expect, it, vi } from "vitest";

const result = (s: string) => ({ breakdown: { translation: `译:${s}`, skeleton: [], parts: [], points: [] }, model: "m", cachedAt: null as number | null, costUsd: 0.001 });
let hasKey = true;
let fail = false;
const resolvers: Record<string, () => void> = {};
const sent: { sentence: string; force: boolean }[] = [];
let cache: Record<string, ReturnType<typeof result>> = {};
vi.mock("../ipc/sentence", () => ({
  sentenceBreakdown: vi.fn(
    (sentence: string, _b: string | null, _a: string | null, force: boolean) =>
      new Promise((res, rej) => {
        sent.push({ sentence, force });
        resolvers[sentence] = () => (fail ? rej("还没有填写 DeepSeek API Key") : res(result(sentence)));
      }),
  ),
  sentenceBreakdownCached: vi.fn(async (sentence: string) => cache[sentence] ?? null),
}));
vi.mock("../ipc/ai", () => ({ aiKeyStatus: vi.fn(async () => hasKey) }));

const { createBreakdown } = await import("./breakdown");
let store = createBreakdown();
const s = () => store.getState();
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  hasKey = true;
  fail = false;
  sent.length = 0;
  cache = {};
  store = createBreakdown();
});

describe("查词页拆解 store", () => {
  it("only shows a cached breakdown and never calls the model by itself", async () => {
    await s().show("A new sentence to break down.");
    expect(s().status).toBe("idle");
    cache["Seen sentence before, cached ok."] = { ...result("x"), cachedAt: 3 };
    await s().show("Seen sentence before, cached ok.");
    expect(s()).toMatchObject({ status: "done", result: { cachedAt: 3 } });
    expect(sent).toEqual([]);
  });

  it("breaks the sentence down when asked, and drops a reply for an old sentence", async () => {
    await s().show("Old sentence that we leave behind.");
    const a = s().run();
    await s().show("Current sentence on screen now.");
    const b = s().run();
    await flush();
    resolvers["Current sentence on screen now."]();
    await b;
    resolvers["Old sentence that we leave behind."]();
    await a;
    expect(s().result?.breakdown.translation).toBe("译:Current sentence on screen now.");
  });

  it("asks for a key when the call fails without one", async () => {
    hasKey = false;
    fail = true;
    await s().show("No key for this sentence here.");
    const p = s().run();
    await flush();
    resolvers["No key for this sentence here."]();
    await p;
    expect(s().status).toBe("nokey");
  });
});
