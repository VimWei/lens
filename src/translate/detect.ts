// 什么时候出「翻译」：一整句外文（不含汉字）；单词、短语交给词典，中文交给「英文怎么说」。

import { isSentence } from "../components/sentence";

/** 一次最多翻多少字（和 Rust 的 translate_ai::MAX_CHARS 一致） */
export const MAX_CHARS = 600;

const HAN = /\p{Script=Han}/u;

export function translatable(text: string): boolean {
  const t = text.trim();
  return !!t && !HAN.test(t) && [...t].length <= MAX_CHARS && isSentence(t);
}
