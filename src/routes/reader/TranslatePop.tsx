// 阅读器里点了「翻译」：译文卡片浮在选区下方（靠近底部时往上挪），Esc 或点卡片外面关闭。

import { useEffect, useRef } from "react";
import { TranslateCard } from "../../components/TranslateCard";
import type { TranslateState } from "./useReaderAnnotations";
import styles from "./TranslatePop.module.css";

const WIDTH = 440;
const GAP = 10;

export function TranslatePop({ state, onClose }: { state: TranslateState; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) onClose();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onDown);
    };
  }, [onClose]);

  const width = Math.min(WIDTH, window.innerWidth - 2 * GAP);
  const left = Math.min(Math.max(state.x - width / 2, GAP), window.innerWidth - width - GAP);
  const top = Math.min(state.y + GAP, window.innerHeight - 240);

  return (
    <div ref={box} className={styles.pop} style={{ left, top, width }} data-annotation-ui="">
      <TranslateCard sentence={state.sentence} before={state.before} after={state.after} auto />
    </div>
  );
}
