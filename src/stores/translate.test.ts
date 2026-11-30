import { beforeEach, describe, expect, it, vi } from "vitest";

const result = (zh: string) => ({ zh, model: "m", cachedAt: null as number | null, costUsd: 0.0001 });
let hasKey = true;
let fail = false;
const resolvers: Record<string, () => void> = {};
const sent: { sentence: string; before: string | null; after: string | null; force: boolean }[] = [];
let cache: Record<string, ReturnType<typeof result>> = {};
vi.mock("../ipc/translate", () => ({
  translateSentence: vi.fn(
    (sentence: string, before: string | null, after: string | null, force: boolean) =>
      new Promise((res, rej) => {
        sent.push({ sentence, before, after, force });
        resolvers[sentence] = () => (fail ? rej("还没有填写 DeepSeek API Key") : res(result(`译:${sentence}`)));
      }),
  ),
  translateCached: vi.fn(async (sentence: string) => cache[sentence] ?? null),
}));
vi.mock("../ipc/ai", () => ({ aiKeyStatus: vi.fn(async () => hasKey) }));

const { createTranslate } = await import("./translate");
let store = createTranslate();
const s = () => store.getState();
const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  hasKey = true;
  fail = false;
  sent.length = 0;
  cache = {};
  store = createTranslate();
});

describe("整句翻译 store", () => {
  it("translates right away in auto mode, passing the context along", async () => {
    const p = s().show({ sentence: "A b c d e.", before: "Prev.", after: null }, true);
    await flush();
    expect(s().status).toBe("loading");
    resolvers["A b c d e."]();
    await p;
    expect(sent).toEqual([{ sentence: "A b c d e.", before: "Prev.", after: null, force: false }]);
    expect(s()).toMatchObject({ status: "done", result: { zh: "译:A b c d e." } });
  });

  it("stays folded in manual mode unless the sentence is cached", async () => {
    await s().show({ sentence: "New one here ok.", before: null, after: null }, false);
    expect(s().status).toBe("idle");
    expect(sent).toEqual([]);
    cache["Seen before here ok."] = { ...result("旧译"), cachedAt: 5 };
    await s().show({ sentence: "Seen before here ok.", before: null, after: null }, false);
    expect(s()).toMatchObject({ status: "done", result: { zh: "旧译" } });
    expect(sent).toEqual([]);
  });

  it("drops a late reply for a sentence that is no longer shown", async () => {
    const a = s().show({ sentence: "First sentence here ok.", before: null, after: null }, true);
    await flush();
    const b = s().show({ sentence: "Second sentence here ok.", before: null, after: null }, true);
    await flush();
    resolvers["Second sentence here ok."]();
    await b;
    resolvers["First sentence here ok."]();
    await a;
    expect(s().result?.zh).toBe("译:Second sentence here ok.");
  });

  it("asks for a key when the call fails without one", async () => {
    hasKey = false;
    fail = true;
    const p = s().show({ sentence: "No key here at all.", before: null, after: null }, true);
    await flush();
    resolvers["No key here at all."]();
    await p;
    expect(s().status).toBe("nokey");
  });

  it("retranslates with force and keeps the old text while waiting", async () => {
    const p = s().show({ sentence: "Redo this one please.", before: null, after: null }, true);
    await flush();
    resolvers["Redo this one please."]();
    await p;
    const r = s().run(true);
    expect(s()).toMatchObject({ status: "loading", result: { zh: "译:Redo this one please." } });
    resolvers["Redo this one please."]();
    await r;
    expect(sent[sent.length - 1].force).toBe(true);
  });
});
