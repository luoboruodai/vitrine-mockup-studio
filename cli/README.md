# 命令行批量渲染（`cli/vitrine-render.mjs`）

「Vitrine · 范样橱窗」的无头批量出图 / 出片工具。它读取 `.vitrine.json` 工程文件（**向后兼容 `.artfan.json`**），启动本机已安装的 Electron 以**隐藏窗口**加载应用，复用与界面完全一致的 `src/export` 导出管线（含 3D 场景、材质、灯光与 2D 文字图层合成），批量产出多尺寸图片或视频（MP4 / WebM / GIF）后自动退出。

> 旧入口 `cli/artfan-render.mjs` 仍保留为兼容 shim：运行它会在 stderr 打印一行弃用提示，并原样转发全部命令行参数到 `cli/vitrine-render.mjs`（退出码同样透传）。新脚本请统一使用 `cli/vitrine-render.mjs` 或 `npm run cli`。

## 前置条件

1. 已安装依赖：`npm install`
2. **已完成构建**（CLI 不启动 Vite 开发服务器，直接加载构建产物）：

   ```bash
   npm run build
   ```

   若缺少 `dist/index.html` 或 `dist-electron/main.js`，CLI 会以退出码 `2` 中止并提示先运行 `npm run build`。

3. Linux 无图形界面环境请用 `xvfb-run -a` 包裹命令（WebGL 需要显示服务）。
4. 视频编码依赖 Electron 内置的 WebCodecs（MP4 用 H.264，WebM 用 VP9 / AV1 / VP8）；若当前环境不支持对应编码器，渲染层会写出明确的错误说明并返回非零退出码，不会静默挂起。

## 快速开始

```bash
# 默认：出 16:9 / 1:1 / 9:16 / 4:5 四个尺寸的 PNG，长边 2160
node cli/vitrine-render.mjs --project ./我的海报.vitrine.json --out ./out

# 使用 npm script（等价于 node cli/vitrine-render.mjs）
npm run cli -- -p ./我的海报.vitrine.json -o ./out

# 兼容旧工程文件（.artfan.json 同样可直接读取）
node cli/vitrine-render.mjs -p ./旧工程.artfan.json -o ./out --sizes 3:4,4:5 --long-edge 1600

# 透明背景 WebP（适合二次合成）
node cli/vitrine-render.mjs -p ./手机壳.vitrine.json -o ./out --sizes 1:1 --format webp --transparent
```

### 视频导出示例（MP4 / WebM / GIF）

```bash
# 9:16 与 16:9 的 30fps MP4（H.264，长边 2160）
node cli/vitrine-render.mjs -p ./产品动画.vitrine.json -o ./out --format mp4 --sizes 9:16,16:9 --long-edge 2160 --fps 30

# 透明背景 WebM（VP9 alpha 通道；关闭透明则用普通 VP9/AV1/VP8）
node cli/vitrine-render.mjs -p ./产品动画.vitrine.json -o ./out --format webm --transparent --fps 30 --long-edge 1080

# GIF 动图（内部限制 ≤15fps、长边 ≤720、总帧数 ≤300，超长时长自动降帧）
node cli/vitrine-render.mjs -p ./产品动画.vitrine.json -o ./out --format gif --sizes 1:1 --long-edge 480 --fps 12

# 接入脚本 / CI：以 JSON 输出结果摘要，并设置 20 分钟超时
node cli/vitrine-render.mjs -p ./产品动画.vitrine.json -o ./out --format mp4 --timeout 1200 --json > result.json
```

## 参数表

| 参数 | 简写 | 必填 | 默认值 | 说明 |
| --- | --- | --- | --- | --- |
| `--project <path>` | `-p` | 是 | — | 工程文件路径（`.vitrine.json`，兼容 `.artfan.json`；需为 `version: 1` 且含 `scene` 字段） |
| `--out <dir>` | `-o` | 是 | — | 输出目录，不存在时自动创建 |
| `--sizes <list>` | `-s` | 否 | `16:9,1:1,9:16,4:5` | 逗号分隔的画幅列表，可选 `auto / 16:9 / 9:16 / 1:1 / 4:5 / 3:4 / 21:9 / 4:3` |
| `--format <fmt>` | `-f` | 否 | `png` | 输出格式：`png / jpg / jpeg / webp / mp4 / webm / gif` |
| `--long-edge <px>` | — | 否 | `2160` | 导出长边像素（16~4096）；最终宽高强制取偶数以满足 H.264 / VP9 等编码器要求 |
| `--fps <n>` | — | 否 | `30` | 视频帧率（1~60），仅视频格式生效；GIF 内部上限 15fps、长边上限 720、总帧数上限 300 |
| `--quality <0..1>` | — | 否 | `0.92` | 质量系数，作用于 `jpeg / webp / mp4 / webm` |
| `--transparent` | — | 否 | `false` | 保留透明背景；支持 `png / webp / webm(VP9 alpha) / gif`，`jpg / jpeg / mp4` 会自动铺场景底色并在终端提示 |
| `--name <prefix>` | — | 否 | 工程名 | 输出文件名前缀，最终文件名为 `<前缀>-<画幅>.<扩展名>`，如 `海报-9x16.png` |
| `--timeout <sec>` | — | 否 | 图片 `300` / 视频 `900` | 超时时间（秒），超时杀死子进程并返回退出码 `124` |
| `--json` | — | 否 | `false` | 以 JSON 输出结果摘要，便于接入 CI 或脚本 |
| `--dry-run` | — | 否 | `false` | 仅校验参数与工程文件并打印渲染计划，**不启动 Electron**（不检查构建产物是否齐全也能跑） |
| `--help` | `-h` | 否 | — | 显示帮助 |

同时支持 `--key value` 与 `--key=value` 两种写法。

### 格式与透明通道速查

| 格式 | 扩展名 | 透明通道 | 说明 |
| --- | --- | --- | --- |
| `png` | `.png` | 支持（`--transparent`） | 无损静帧 |
| `jpg` / `jpeg` | `.jpg` | 不支持（自动铺底色） | 有损静帧，受 `--quality` 控制 |
| `webp` | `.webp` | 支持（`--transparent`） | 适合电商 / 社媒二次合成 |
| `mp4` | `.mp4` | 不支持（自动铺底色） | WebCodecs H.264（AVCC）+ MP4 `fastStart: in-memory` |
| `webm` | `.webm` | 支持（VP9 alpha） | 优先 VP9，非透明降级 AV1 → VP8 |
| `gif` | `.gif` | 支持（1-bit alpha 透明索引） | `gifenc` 量化编码，≤15fps / ≤720px / ≤300 帧 |

## 典型工作流

**改一张图 → 批量出全套社媒尺寸**

1. 在应用里搭好样机、贴图、文案与灯光，保存为 `秋季上新.vitrine.json`；
2. 只改某张贴图或标题后再次保存（或另存）；
3. 一行命令出全套：

   ```bash
   node cli/vitrine-render.mjs -p ./秋季上新.vitrine.json -o ./dist-social --sizes 16:9,1:1,9:16,4:5,3:4
   ```

4. 在 `./dist-social` 拿到 `秋季上新-16x9.png`、`秋季上新-1x1.png`、`秋季上新-9x16.png`、`秋季上新-4x5.png`、`秋季上新-3x4.png`。

## 退出码

| 退出码 | 含义 |
| --- | --- |
| `0` | 全部任务渲染成功（或 `--help` / `--dry-run` 正常执行） |
| `1` | 参数错误、工程文件不存在或格式无效、Electron 提前退出、渲染层返回 `ok: false` 或输出未生成 |
| `2` | 缺少构建产物（`dist/index.html`、`dist-electron/main.js`）或缺少本机 Electron 可执行文件 |
| `124` | 渲染超时（超过 `--timeout` 指定的秒数） |

## 与主进程 / 渲染层的对接约定

CLI 本身**不**做渲染，它通过以下三种等价通道把任务交给 Electron：

1. **命令行参数**：`--vitrine-cli=1`、`--vitrine-cli-job=<任务单路径>`、`--vitrine-cli-result=<结果文件路径>`、`--vitrine-headless=1`
2. **环境变量**：`VITRINE_CLI=1`、`VITRINE_HEADLESS=1`、`VITRINE_CLI_JOB`、`VITRINE_CLI_RESULT`、`VITRINE_CLI_PROJECT`、`VITRINE_CLI_OUT`、`VITRINE_RENDERER_QUERY`
   （主进程优先读取 `VITRINE_*`，同时兼容旧的 `ARTFAN_*` 变量与 `--artfan-*` 参数；新 CLI 只写入 `VITRINE_*`。）
3. **页面查询参数**：`?cli=1&job=<任务单路径>&project=<工程路径>`（即 `VITRINE_RENDERER_QUERY` 的值；核心约定为 `cli=1&job=<encoded>`）

此外 CLI 会自动传入 `--disable-background-timer-throttling`、`--disable-renderer-backgrounding`、`--disable-backgrounding-occluded-windows`，确保隐藏窗口下 `requestAnimationFrame` 不被节流。

临时文件写入系统临时目录（`os.tmpdir()`），文件名前缀为 `vitrine-cli-job-` 与 `vitrine-cli-result-`（形如 `vitrine-cli-job-<pid>-<ts>.json`）。

**任务单 JSON（CLI 写入 `VITRINE_CLI_JOB` 指向的文件）**

```jsonc
{
  "version": 1,
  "createdAt": "2026-01-01T00:00:00.000Z",
  "projectPath": "/abs/path/海报.vitrine.json",
  "outDir": "/abs/path/out",
  "resultFile": "/tmp/vitrine-cli-result-<pid>-<ts>.json",
  "tasks": [
    {
      "index": 0,
      "aspect": "16:9",
      "width": 2160,
      "height": 1216,
      "fileName": "海报-16x9.png",
      "settings": {
        "kind": "image",
        "imageFormat": "png",
        "videoFormat": "mp4",
        "longEdge": 2160,
        "fps": 30,
        "quality": 0.92,
        "transparent": false,
        "fileName": "海报-16x9.png"
      }
    }
  ]
}
```

（视频任务的 `settings.kind` 为 `"video"`，`settings.videoFormat` 为 `mp4 / webm / gif` 之一，`settings.imageFormat` 取 `--format` 对应的图像格式或工程默认导出设置。）

**结果 JSON（渲染层写回 `resultFile`）**

```jsonc
// 成功
{ "ok": true, "outputs": [{ "aspect": "16:9", "filePath": "/abs/path/out/海报-16x9.png", "width": 2160, "height": 1216, "durationMs": 420 }] }
// 失败
{ "ok": false, "error": "中文错误说明" }
```

渲染层（`src/cli-runner/runCliJob.ts`）逐项执行 `loadDocument` → `setAspect(task.aspect)` → `patchExport(task.settings)` → 等待画布比例与 drawing buffer 同步 → `exportStill` / `exportVideo` → 通过 `saveFileSilent` 写入 `path.join(outDir, task.fileName)`，全部完成后写回 `resultFile` 并触发主进程退出。

CLI 每 250ms 轮询 `resultFile` 并监听子进程 `exit`：读到完整合法的结果 JSON 后会回收 Electron 子进程并清理临时任务单 / 结果文件。渲染层或主进程输出带 `[vitrine-cli]` 前缀的 `stdout` 日志会被 CLI 原样透传到终端。

---

## English Quick Reference

`cli/vitrine-render.mjs` is Vitrine's headless batch renderer. It spawns a hidden Electron window against the built app (`dist/` + `dist-electron/`), reusing the in-app still/video export pipeline (`exportStill` / `exportVideo`) to render multiple aspect ratios from a single project file.

**Install & build first:**

```bash
npm install
npm run build
# Linux without a display: wrap with xvfb-run -a
```

**Usage:**

```bash
node cli/vitrine-render.mjs --project ./demo.vitrine.json --out ./out [options]
# Legacy .artfan.json files are accepted too:
node cli/vitrine-render.mjs -p ./legacy.artfan.json -o ./out
# Deprecated compatibility shim (prints a warning to stderr and forwards):
node cli/artfan-render.mjs -p ./legacy.artfan.json -o ./out
```

**Options:**

- `-p, --project <path>` (required): `.vitrine.json` (or legacy `.artfan.json`) project file (`version: 1` with `scene`).
- `-o, --out <dir>` (required): output directory (auto-created).
- `-s, --sizes <list>`: default `16:9,1:1,9:16,4:5`; choices `auto, 16:9, 9:16, 1:1, 4:5, 3:4, 21:9, 4:3`.
- `-f, --format <fmt>`: `png` (default), `jpg`, `jpeg`, `webp`, `mp4`, `webm`, `gif`.
- `--long-edge <px>`: default `2160`, range `16..4096`; output width/height are rounded to even numbers.
- `--fps <n>`: default `30`, range `1..60` (GIF internally caps at 15fps, 720px long edge, 300 frames).
- `--quality <0..1>`: default `0.92` (jpeg/webp/mp4/webm).
- `--transparent`: keeps alpha for `png`, `webp`, `webm` (VP9 alpha), and `gif`; `jpg`/`mp4` fill with the scene backdrop color.
- `--name <prefix>`: output filename prefix (defaults to project name, falling back to `vitrine-mockup`).
- `--timeout <sec>`: defaults to `300`s for images and `900`s for videos; on timeout exits with `124`.
- `--json`: print a JSON summary; `--dry-run`: validate and print the plan without launching Electron; `-h, --help`: show help.

**Examples:**

```bash
# Stills (social media set)
node cli/vitrine-render.mjs -p ./poster.vitrine.json -o ./out --sizes 16:9,1:1,9:16,4:5 --format png
# MP4 (H.264) 30fps
node cli/vitrine-render.mjs -p ./motion.vitrine.json -o ./out --format mp4 --sizes 9:16,16:9 --fps 30 --long-edge 2160
# Transparent WebM (VP9 alpha) and GIF
node cli/vitrine-render.mjs -p ./motion.vitrine.json -o ./out --format webm --transparent --fps 30
node cli/vitrine-render.mjs -p ./motion.vitrine.json -o ./out --format gif --long-edge 480 --fps 12
```

**Exit codes:** `0` success (`--help` / `--dry-run` included) · `1` bad arguments, invalid/missing project, render failure, or early Electron exit · `2` missing build artifacts or missing local Electron binary · `124` timeout.

**IPC / process contract:** the launcher passes `--vitrine-cli=1`, `--vitrine-headless=1`, `--vitrine-cli-job=`, `--vitrine-cli-result=` plus env vars `VITRINE_CLI`, `VITRINE_HEADLESS`, `VITRINE_CLI_JOB`, `VITRINE_CLI_RESULT`, `VITRINE_CLI_PROJECT`, `VITRINE_CLI_OUT`, `VITRINE_RENDERER_QUERY` (`cli=1&job=...&project=...`). Progress logs prefixed with `[vitrine-cli]` on stdout are forwarded to the terminal. Temp files are named `vitrine-cli-job-*` and `vitrine-cli-result-*` in `os.tmpdir()` and removed on completion.
