# 代码结构

词镜 Lens 是 Tauri 2 桌面应用，目前只支持 Windows 10 1809+ / Windows 11：
- 后端用 Rust（`src-tauri/`）。
- 界面用 React + TypeScript（`src/`），运行在 WebView2 里。

本文说明代码怎么分块、数据放在哪，以及几处不太直观的设计。各功能的具体规则写在对应源文件开头的注释里。

## 总体分工

```
┌──────── 界面（WebView2，React）────────┐        ┌──────────── Rust ────────────┐
│ main 主窗口   popup 迷你弹窗            │  命令  │ commands/  ← 界面能调的全部命令 │
│ export-render 隐藏导出窗口  webdict 网页│◄──────►│ query/ dict/ online/  查词     │
│                                        │  事件  │ capture/              取词     │
└────────────────────────────────────────┘        │ export/ batch/        导出     │
                                                  │ db/ + SQLite          存储     │
                                                  └──────────────────────────────┘
```

- **Rust 管数据和重活**：词典解析与索引、数据库、取词、文件读写、导出调度、联网请求都在 Rust。界面只负责显示和交互。
- **查词结果逐部推送**：`lookup` 立即返回一个请求号，各部词典查完一部就发一次事件。界面先画出骨架卡片，结果到一个填一个。慢的词典（在线词典）不拖住快的。
- **长任务都在后台跑**：建索引、批量导出、全书扫描都通过事件报进度，可以取消。

## 后端（`src-tauri/src/`）

| 模块 | 内容 |
|---|---|
| `dict/` | 词典引擎。mdx / mdd、StarDict、JSON 三种格式，统一成 `DictSource`；`index.rs` 是 FST 词头索引（前缀、模糊查询） |
| `query/` | 查询管线：归一化 → 按场景配置组并发查各词典 → 逐部推送；都没查到时给模糊候选 |
| `online/` | 在线词典（API 模式、网页模式）、缓存、限速；API Key 存在 Windows 凭据管理器 |
| `fulltext.rs` | 反查（中文 → 英文）和正文搜索，每部词典一个 SQLite FTS 索引文件 |
| `capture/` | 划词取词：全局热键、Ctrl+C+C 键盘钩子、UI Automation 取选区和所在句子，取不到时回退剪贴板 |
| `lemma.rs` `freq.rs` `wordnet.rs` `coca.rs` | 原形还原、内置词频（wordfreq）、内置 WordNet、用户导入的 COCA 词表 |
| `context_sense.rs` `word_family.rs` `senses.rs` | 语境释义、词汇网络、义项图谱 |
| `epub.rs` `mobi/` `epub_write.rs` | 电子书：EPUB 直接读；mobi / azw3 和重排后的 PDF 先转成 EPUB 再入书库 |
| `scan.rs` `study.rs` `digest.rs` `wiki.rs` | 文章生词扫描、全书预习、精读本、读前导读 |
| `ai.rs` `*_ai.rs` | AI 例句、长难句拆解、英文怎么说、导读，接 DeepSeek（OpenAI 兼容接口），结果按请求缓存 |
| `vocab_test.rs` `review.rs` | 词汇量测试（出题与估算）、间隔复习调度（FSRS），都是纯函数 |
| `export/` `batch/` | 单词导出（PDF / HTML）和批量导出流水线（查词 × N → 渲染 × 1 → 写盘 × 1，断点续传） |
| `anki_pkg.rs` `wordbook_export.rs` `audio*.rs` | 生词本导出：Anki 牌组包、Anki 文本、CSV；发音提取与 Speex 转码 |
| `db/` | SQLite 各表的读写；`migrations.rs` 按顺序执行 `src-tauri/migrations/*.sql` |
| `settings.rs` `themes.rs` | `settings.json` 的结构与默认值、自定义主题的校验 |
| `protocol.rs` | `lens://` 协议：界面通过它读词典里的图片、CSS、发音 |
| `clipboard.rs` | 同时写 CF_HTML 和纯文本 |
| `portable.rs` `update.rs` `logging.rs` | 便携版、检查新版本、日志 |

## 界面（`src/`）

| 目录 | 内容 |
|---|---|
| `windows/` | 每个窗口的入口：`main`、`popup`、`export`（隐藏的导出渲染窗口）。第四个窗口 `webdict` 是在线词典的网页模式，由 Rust 直接打开网页（`commands/online.rs`），没有自己的界面代码；周报是主窗口里的对话框（`weekly/`），不是独立窗口 |
| `routes/` | 主窗口各页：查词、历史、生词本、阅读、反查、设置、主题库 |
| `components/` | 跨页面的组件（词典卡片、搜索框、导出对话框、词汇量测试等） |
| `dict-render/` | 词典正文渲染：清洗、改写资源地址、在 Shadow DOM 里显示、修正对比度 |
| `copy/` | 复制成 Markdown / 富文本 / 纯文本 / HTML 源码 |
| `export-templates/` `export/` | 导出文档的模板和资源内联 |
| `pdf/` | PDF 导入（pdf.js 取文字、判断扫描版、重排） |
| `ipc/` | 对 Rust 命令和事件的类型化封装，界面只通过这一层调后端 |
| `stores/` | zustand 状态 |
| `theme/` | 主题变量（`tokens.css`）和主题元数据 |
| `i18n/` | 界面英文翻译：键就是源码里的中文 |

## 数据放在哪

默认在 `%APPDATA%\Lens\`。便携版（exe 旁边有 `portable.txt`）放在 exe 旁边的 `data\`。

- `lens.db`：SQLite（WAL 模式）。历史、语境句、生词本、复习记录、文章、书库、批注、AI 缓存等都在这里。表结构见 `src-tauri/migrations/`。
- `settings.json`：全部设置，界面改动 300ms 防抖后写回。
- `index\`：每部词典的词头索引和全文索引。词典文件本身不复制，只记录原路径。
- `logs\`：按天滚动的日志，保留 7 天。
- API Key 不在这个目录里，存在 Windows 凭据管理器。

## 几处设计

- **迷你弹窗常驻隐藏**：启动时就创建，取词时只做定位和显示，不每次新建窗口。这样从按下快捷键到弹出才够快。
- **词典正文放在 Shadow DOM 里**：每部词典自带的 CSS 只作用于自己的卡片，不会互相污染，也不会影响界面。正文先用 DOMPurify 清洗，词典脚本不运行。
- **颜色只用主题变量**：前端所有颜色都引用 `src/theme/tokens.css` 的变量，换主题只换变量。
- **复制富文本时同时附纯文本**：Word 这类程序读 HTML，代码编辑器、聊天框只读纯文本。纯文本按看得见的版式转出，不包含隐藏内容。
- **PDF 用 WebView2 打印生成**：导出窗口渲染好文档后调用 `PrintToPdf`，PDF 里的文字可选、可搜索。
- **数据库迁移只加不改**：已发布的迁移文件不再修改，新字段另写一个迁移。

## 开发

```powershell
pnpm install
pnpm tauri dev      # 开发运行
pnpm test           # 前端测试（vitest）
cd src-tauri; cargo test   # 后端测试
pnpm tauri build    # 打安装包
pnpm portable       # 打便携版压缩包
```

`scripts/` 里是生成内置数据的脚本：内置词典、词频表、WordNet、词汇量测试题。
