// 从《A Frequency Dictionary of Contemporary American English》那份 2 万词 PDF 的文字里解析出 COCA 词表，
// 结果和 coca.rs 读的 coca20k.json 一样。
//
// 每个词条在 PDF 里是这样排的：
//   排名 词元 词性            例：1 the a
//   搭配词（可能按 adj / noun / verb / misc / adv 分组，跨好几行）
//   ● 近义词，|| 分组        （有的词没有）
//   频次 | 分布度 语体字母     例：3872477 | 0.96 S F
// 排名必须一个接一个，跳号的那行不当词头（正文里也有「数字 词 字母」样子的行）。

export interface CocaEntry {
  rank: number;
  lemma: string;
  pos: string;
  freq?: number;
  disp?: number;
  register?: string;
  synonyms: string[];
  /** 分组名 adj / noun / verb / misc / adv / all → 逗号分隔的搭配词 */
  collocates: Record<string, string>;
}

export interface TextItem {
  str: string;
  hasEOL: boolean;
}

/** pdf.js 一页的文字块拼成行。只按 hasEOL 断行：搭配词里的 • 比正文高一点，按纵坐标分行会错 */
export function itemsToLines(items: TextItem[]): string[] {
  const lines: string[] = [];
  let cur = "";
  let open = false;
  for (const it of items) {
    cur += it.str;
    open = true;
    if (it.hasEOL) {
      lines.push(cur);
      cur = "";
      open = false;
    }
  }
  if (open) lines.push(cur);
  return lines;
}

const HEAD_RE = /^(\d{1,5}) (.+?) ([a-z])\s*$/;
// 分布度偶尔被识别成字母 o / O
const FREQ_RE = /^([\d,]+) ?\| ?([\d.oO]+)\s*((?:[SFMNA]\s*)*)$/;
const W = "[\\p{L}\\p{N}_]";
const HYPHEN_RE = new RegExp(`(${W})- (${W})`, "gu");
const LABEL_RE = new RegExp(`(?<!${W})(adj|noun|verb|misc|adv)(?!${W})`, "u");

/** 每页的行（第一页是说明，跳过）→ 词条 */
export function parseCocaPages(pages: string[][]): CocaEntry[] {
  const lines: string[] = [];
  for (const page of pages.slice(1)) {
    const pl = page.map((l) => l.trimEnd());
    // 去掉页首的页码和空行
    let i = 0;
    while (i < pl.length && (pl[i].trim() === "" || /^\d+$/.test(pl[i].trim()))) i++;
    lines.push(...pl.slice(i));
  }

  const entries: CocaEntry[] = [];
  const bodies: string[][] = [];
  let cur: CocaEntry | null = null;
  let expect = 1;
  for (const ln of lines) {
    const s = ln.trim();
    if (!s) continue;
    const head = HEAD_RE.exec(s);
    if (head && Number(head[1]) === expect) {
      cur = { rank: expect, lemma: head[2], pos: head[3], synonyms: [], collocates: {} };
      entries.push(cur);
      bodies.push([]);
      expect++;
      continue;
    }
    if (!cur || cur.freq !== undefined) continue;
    const f = FREQ_RE.exec(s);
    if (f) {
      cur.freq = Number(f[1].replace(/,/g, ""));
      cur.disp = Number(f[2].replace(/[oO]/g, "0")) || 0;
      cur.register = f[3].split(/\s+/).filter(Boolean).join(" ");
      continue;
    }
    bodies[bodies.length - 1].push(s);
  }

  entries.forEach((e, i) => {
    const text = bodies[i].join(" ").replace(HYPHEN_RE, "$1-$2");
    const at = text.indexOf("●");
    const coll = (at < 0 ? text : text.slice(0, at)).trim();
    const syn = at < 0 ? "" : text.slice(at + 1);
    e.synonyms = syn.trim() ? syn.split("||").map((g) => g.trim()) : [];
    const parts = coll.split(LABEL_RE);
    if (parts.length > 1 && parts[0].trim() === "") {
      for (let k = 1; k + 1 < parts.length; k += 2) e.collocates[parts[k]] = stripCommas(parts[k + 1]);
    } else {
      e.collocates.all = coll;
    }
  });
  return entries;
}

/** 两头的空白和逗号 */
function stripCommas(s: string): string {
  return s.trim().replace(/^,+|,+$/g, "").trim();
}
