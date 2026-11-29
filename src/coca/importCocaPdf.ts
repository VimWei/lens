// 直接导入 COCA 2 万词频表 PDF：pdf.js 逐页取文字 → parsePdf 解析 → 交给 Rust 存成 coca20k.json。
// pdf.js 和 Tauri 调用都通过 deps 传进来，测试时换成假的。

import { invoke } from "@tauri-apps/api/core";
import type { CocaStatus } from "../ipc/ai";
import { tr } from "../i18n";
import { loadPdf, readLines } from "../pdf/pdfjs";
import { parseCocaPages, type CocaEntry } from "./parsePdf";

/** 认出的词条少于这个数，就不是那份词表（和 coca.rs 的下限一致） */
const MIN_ENTRIES = 1000;

interface Doc {
  numPages: number;
  destroy(): unknown;
}

export interface CocaPdfDeps {
  read(path: string): Promise<Uint8Array>;
  load(data: Uint8Array): Promise<Doc>;
  lines(doc: Doc, page: number): Promise<string[]>;
  save(entries: CocaEntry[]): Promise<CocaStatus>;
}

type Real = Parameters<typeof readLines>[0];

const tauriDeps: CocaPdfDeps = {
  read: (path) => invoke<ArrayBuffer>("pdf_read", { path }).then((b) => new Uint8Array(b)),
  load: (data) => loadPdf(data),
  lines: (doc, n) => readLines(doc as unknown as Real, n),
  save: (entries) => invoke<CocaStatus>("coca_save", { entries }),
};

/** 导入，`onProgress(已读页数, 总页数)` */
export async function importCocaPdf(path: string, onProgress: (done: number, total: number) => void, deps: CocaPdfDeps = tauriDeps): Promise<CocaStatus> {
  const doc = await deps.load(await deps.read(path));
  let entries: CocaEntry[];
  try {
    const pages: string[][] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      pages.push(await deps.lines(doc, n));
      onProgress(n, doc.numPages);
    }
    entries = parseCocaPages(pages);
  } finally {
    await doc.destroy();
  }
  if (entries.length < MIN_ENTRIES) {
    throw new Error(
      tr(
        "这份 PDF 里只认出 {n} 条，不像 COCA 2 万词频表。Lens 认的是 Davies 与 Gardner 编《A Frequency Dictionary of Contemporary American English》那份能选中文字的 PDF（每个词带搭配词和频次）；扫描版、只有词表的版本认不出。",
        { n: entries.length },
      ),
    );
  }
  return deps.save(entries);
}
