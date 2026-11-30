// 整句翻译（Rust：commands/ai.rs · translate_ai.rs）

import { invoke } from "@tauri-apps/api/core";

export interface TranslateResult {
  zh: string;
  model: string;
  /** 缓存里取的：当时翻的时间；刚翻的为 null */
  cachedAt: number | null;
  costUsd: number;
}

/** 翻译一句（先查缓存；force 时重新翻）；前后句只作参考 */
export const translateSentence = (sentence: string, before: string | null, after: string | null, force: boolean) =>
  invoke<TranslateResult>("translate_sentence", { sentence, before, after, force });

/** 只查缓存，不联网 */
export const translateCached = (sentence: string) => invoke<TranslateResult | null>("translate_cached", { sentence });
