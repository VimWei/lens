# CLI 查词方案（探索稿）

> 状态：**待验证，未实现**。所有耗时数字都是估算，落地前先做第 6 节的基准测量。
> 日期：2026-11-29

## 1. 问题

GUI 词典的冷启动成本决定了使用率：开机不想启动（慢），临时想查也不想启动（慢），最后宁可用 AI。GoldenDict 一类软件都有这个毛病。

目标形态：**启动即查、查完即走、可以嵌进 shell / 编辑器 / 启动器**。

## 2. 结论

- **可行**。Lens 的查询核心本来就在 Rust，索引是 mmap 的 FST，前端不参与；慢的是 WebView2，不是查词。
- 现有 `AppState`、`DictRegistry`、`DictSource::lookup`、`gloss` 都能直接复用，主要缺口是「一个不依赖 Tauri 的入口」和「一个不依赖 Tauri 的查询函数」。
- 推荐先做**独立的 `lens-cli.exe`**（控制台子系统，避免 `--query` 分支没有控制台的问题），先链接 `lens_lib`，实测后再决定是否拆出 `lens-core`。

## 3. 冷启动成本拆解

以下为量级估算，待第 6 节实测确认。

| 阶段 | GUI 启动 | CLI 启动 | 备注 |
|---|---|---|---|
| 进程加载（28MB 镜像 + 导入表） | 5–15ms | 5–15ms | 未签名 exe 还要加杀软扫描时间 |
| WebView2 运行时 + 子进程 | **200–800ms** | 不触发 | `msedgewebview2.exe` 及其 GPU/网络子进程 |
| 页面 / React 执行 | 100–300ms | 不触发 | |
| Tauri 事件循环、窗口、托盘、热键 | 20–50ms | 不触发 | `AppState::init` 里的写操作也要裁掉 |
| SQLite + 设置 + 词典 mmap | 10–40ms | 10–40ms | |
| 实际查询 | 1–10ms | 1–10ms | |

预期：**CLI 冷启动 40–80ms，热文件缓存 15–30ms**；守护进程形态可到 5ms 以内。

## 4. 关于「自带 webview 就快不起来」

这个判断对**界面本身就是 webview** 的应用成立（Electron、QtWebEngine、GoldenDict-Qt）：它们的启动路径必然包含引擎初始化和页面加载，有 300ms–1s 的地板。

但对 CLI 路径不成立，因为**链接 ≠ 初始化**：

- WebView2 是系统运行时，且是独立进程；只有创建窗口、初始化 WebView2 环境时才会拉起。
- Tauri 2 默认静态链接 WebView2Loader。本仓库的便携版产物是**单个 28MB 的 `Lens.exe`，同目录没有任何 DLL**——28MB 是 Rust 代码加内置数据，不是打包的 Chromium。
- 一个不走 `lens_lib::run()` 的 CLI 分支永远不会碰这条路径。

专家顾虑真正对应的问题是：如果 CLI 直接复用 `lens_lib`，会把整套 Tauri/wry/webview2-com 链接进去——不会初始化，但会增大二进制、拉长加载和杀毒扫描。所以正确的应对是让 CLI 尽量少链接 GUI 那一层，而不是放弃 CLI。

## 5. 三种形态

| 形态 | 链接体积 | 冷启动预期 | 代价 |
|---|---|---|---|
| A. 同 exe 加 `--query` 分支 | 28MB（带 Tauri） | 40–80ms | release 是 `windows_subsystem = "windows"`，没有控制台，需要 `AttachConsole(ATTACH_PARENT_PROCESS)` 重开 stdout |
| B. 独立 `lens-cli.exe` + `lens_lib` | 28MB（带 Tauri） | 40–80ms | 控制台天生正确；仍链接 GUI 栈 |
| C. 独立 bin + `lens-core` crate | 几 MB | 20–50ms | 需要先拆 crate，工作量最大 |
| D. 常驻守护进程 + 命名管道 | 同 B/C | 首次同 B，之后 <5ms | 生命周期、崩溃恢复、版本匹配 |

推荐顺序：**B（MVP）→ 补输出/集成 → 实测不够再上 D → 长期再考虑 C**。

## 6. 现有代码盘点（当前 commit）

### 可直接复用

| 位置 | 内容 |
|---|---|
| `src-tauri/src/app_state.rs:35` | `AppState::init(root)`，不依赖 Tauri，只做 SQLite / 设置 / 词典注册表 / 在线注册表 |
| `src-tauri/src/dict/mod.rs:75` | `DictSource` trait，`lookup()` 同步返回 `Vec<RawEntry>` |
| `src-tauri/src/dict/mod.rs:158` | `DictRegistry::load_all`，只加载已建好索引的词典 |
| `src-tauri/src/gloss.rs:75,120` | `chinese_gloss` / `chinese_senses`，可直接产出紧凑释义，不必把 HTML 塞进终端 |
| `src-tauri/src/portable.rs:18` | `base()`，便携版判定；安装版回退 `%APPDATA%\Lens` |
| `src-tauri/Cargo.toml:13` | `crate-type` 含 `rlib`，可以加 bin target 复用 |

### 需要改造

1. **模块私有**：`lib.rs` 里全是 `mod`。建议加一个薄门面 `pub mod core_api`（或 `cli`），而不是把 50 个模块全公开。
2. **`query::run` 依赖 `AppHandle` 和事件**（`src-tauri/src/query/mod.rs:249`）。建议改成接收 sink：GUI 传 emit 闭包，CLI 传打印闭包，两条前端共用同一份查询逻辑，避免行为漂移。
3. **初始化裁剪**：`AppState::init` 会做孤儿索引清理、在线缓存清理、批量导出状态修正（写操作），还会起 COCA/WordNet 后台线程。CLI 需要一个 `init_lite`：只读打开 DB，跳过写操作和后台加载。
4. **SQLite 并发**：与运行中的 GUI 共用 `lens.db` 没问题（WAL 允许多读），但要设 `busy_timeout`；CLI 默认不写历史，否则既慢又污染记录。
5. **无索引时**：CLI 不建索引，直接报「该词典尚未建索引」。
6. **在线词典**：默认关闭，`--online` 才开启，否则网络会把单次查询拖到秒级。
7. **控制台**：见第 5 节 A 形态的 `AttachConsole` 问题；推荐 B 形态绕开。

## 7. 分阶段实施

### Phase 0：基准测量（先做这个）

用数据结束「链接 Tauri 会不会拖慢启动」的争论：

1. 空 bin，只链接 `lens_lib`、不调用 `run()`；循环 20 次记录进程墙钟时间。
2. 纯 `std` 空 bin 做对照。
3. 分别计时 `AppState::init` 和一次 `lookup`。
4. 记录 `Lens.exe --version` 这类最短路径的启动时间，作为 GUI 参考。

判据：如果「链接 Tauri 但不初始化」与纯 std 差距很小（<20ms），直接走 B；差距大就优先拆 `lens-core`。

### Phase 1：MVP

- 新增 `src/bin/lens-cli.rs`（或 `src-tauri/src/bin/`），控制台子系统。
- 参数：`lens-cli <word>`，默认本地词典、当前配置组、紧凑输出、不写历史。
- 复用 `AppState::init` + `DictRegistry` + `DictSource::lookup`，Rust 侧渲染纯文本。
- 不接受在线词典、不建索引。

### Phase 2：输出与集成

- `--json`（`LookupResult` 已可序列化）、`--dict <name>`、`--first`、`--md`、`--suggest`。
- `--no-history` 默认开；`--history` 才写库。
- shell 集成示例：PowerShell 包装、`fzf` 候选、编辑器任务、启动器别名。

### Phase 3：守护进程（可选）

- 命名管道 `\\.\pipe\lens-query`，首次调用启动，空闲 10 分钟退出。
- 解决冷启动和杀软重复扫描；查询 <5ms。

### Phase 4：拆 `lens-core`（可选）

- 把 `dict/ query/ db/ settings/ gloss/` 抽成不依赖 Tauri 的 crate，GUI 和 CLI 各自链接。
- 符合 ARCHITECTURE.md 的定位：Rust 管数据，界面只负责显示。

## 8. CLI 接口草案

```
lens-cli <word> [--dict <name>] [--first] [--json] [--md] [--suggest] [--online] [--history]
```

默认输出：

```
$ lens-cli ubiquitous
ubiquitous  /juːˈbɪkwɪtəs/  adj.
  [牛津] 似乎无所不在的；十分普遍的
  [朗文] 无处不在的
  [柯林斯] 无处不在的
```

退出码：`0` 命中，`1` 未命中，`2` 参数错误，`3` 索引未就绪。

## 9. 验收标准

- `lens-cli <word>` 冷启动（无文件缓存）**< 100ms**，热缓存 **< 40ms**。
- 与 GUI 查词结果（同一配置组）一致。
- 与运行中的 GUI 同时使用不报错、不写坏数据库。
- 未填 API Key、未联网时完全离线可用。
- 不影响 GUI 现有行为；CLI 是新增入口，不改现有命令语义。

## 10. 风险与未决问题

- **两条代码路径漂移**：用 sink 化的查询函数规避；CLI 不复制查询逻辑。
- **杀毒扫描**：未签名大 exe 每次启动可能多花 20–100ms；加排除项或上守护进程。
- **索引版本**：CLI 与 GUI 共享索引文件，需确认版本/重建逻辑一致。
- **便携版与安装版**：CLI 必须能正确识别数据目录（`portable.txt` 判定）。
- **是否发布**：独立 exe 需要打包进安装包和便携包；命名、路径、是否加 PATH 都要定。

## 11. 参考

- `ARCHITECTURE.md`：模块分工与数据位置
- 先例：`sdcv`（StarDict 的命令行版），证明该模型成立；Lens 的差异是 mdx/mdd 和现代索引
