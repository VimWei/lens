// 查词页的「拆解」卡片：一张卡一个 store。拆解比翻译重，不自动拆——换了句子只读缓存，点开才请求；
// 换了句子，旧句子的结果回来就丢掉。阅读器右栏的拆解另有 stores/sentences（按篇累积）。

import { createStore } from "zustand/vanilla";
import { aiKeyStatus } from "../ipc/ai";
import { sentenceBreakdown, sentenceBreakdownCached, type BreakdownResult } from "../ipc/sentence";

export type BreakdownStatus = "idle" | "loading" | "done" | "error" | "nokey";

export interface BreakdownState {
  sentence: string | null;
  status: BreakdownStatus;
  result?: BreakdownResult;
  error?: string;
  /** 换了句子：有缓存就直接显示（不花钱），没有就折叠着 */
  show: (sentence: string) => Promise<void>;
  /** 拆当前这句；force = 重新拆 */
  run: (force?: boolean) => Promise<void>;
}

export function createBreakdown() {
  return createStore<BreakdownState>((set, get) => ({
    sentence: null,
    status: "idle",
    show: async (sentence) => {
      set({ sentence, status: "idle", result: undefined, error: undefined });
      const hit = await sentenceBreakdownCached(sentence).catch(() => null);
      if (get().sentence === sentence && get().status === "idle" && hit) set({ status: "done", result: hit });
    },
    run: async (force = false) => {
      const sentence = get().sentence;
      if (!sentence) return;
      set({ status: "loading", error: undefined, ...(force ? {} : { result: undefined }) });
      try {
        const result = await sentenceBreakdown(sentence, null, null, force);
        if (get().sentence === sentence) set({ status: "done", result });
      } catch (e) {
        const hasKey = await aiKeyStatus().catch(() => true);
        if (get().sentence === sentence) set(hasKey ? { status: "error", error: String(e) } : { status: "nokey" });
      }
    },
  }));
}
