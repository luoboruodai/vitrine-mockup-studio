# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Planned

- Apple Developer ID 正式签名与公证（notarization）、Windows 代码签名与自动更新（详见 README「路线图」）。

## [1.0.0] - 2026-12-29

首个以 **Vitrine · 范样橱窗** 品牌发布的版本，提供 macOS（Apple Silicon / Intel）与 Windows（x64）桌面安装包及无头批量渲染 CLI。

> **签名与验证边界说明**：本版 macOS 安装包采用 ad-hoc 签名、未经 Apple 公证，首次打开需右键「打开」或执行 `xattr -cr /Applications/Vitrine.app`；Windows 安装包未做代码签名，SmartScreen 提示需点「更多信息 → 仍要运行」。Windows 包尚未在真实 Windows 机器上完成运行验证；MP4 / WebM / GIF 视频导出依赖运行环境的 WebCodecs 编码能力，以应用内实时探测结果为准。

### Added

- **37 款纯程序化 3D 样机**（厘米级参数建模，无外部 GLB / HDR 二进制依赖）：
  - 数码设备（9）、平面印刷（10）、包装器物（9）、服饰配件（4）、场景装置（5）。
  - 6 套官方场景预设（4 套静态 + 2 套动态）与 18 种 PBR 材质预设。
- **摄影棚系统**：8 套程序化 Lightformer 环境（柔光棚、暗调轮廓、美术馆天窗、日落暖阳、赛博霓虹、工业 Loft、陶土白棚、沙漠暮色）、4 种地面模式（无 / 阴影 / 反射 / 陶土）、纯色 / 渐变 / 图片 / 透明背景、等效全画幅焦距与景深（DOF / 光圈 / 对焦距离）、Bloom / 色差 / 曝光 / 对比度 / 饱和度后期调节。
- **贴图系统**：图片与视频素材本地导入（支持直接拖入窗口），多槽位绑定，`cover` / `contain` / `stretch` 适配，UV 偏移、缩放、旋转、圆角与不透明度调节，纹理缓存按素材驱逐与清理。
- **杂志感 2D 文字图层**：画布内拖拽定位、双击编辑、字重 / 字距 / 行高 / 描边 / 底衬样式，导出与 DOM 预览使用同一套锚点合成。
- **关键帧动画与两点运镜**：简易「设起始 / 设结束」相机两点动画、多属性关键帧时间轴（相机位置 / 目标 / 焦距、对象位移 / 旋转 / 缩放、文字位置 / 不透明度 / 旋转、环境旋转、背景不透明度）、11 种缓动曲线与 10 个一键运镜预设。
- **多画幅静帧与视频导出**：支持 `auto` / `16:9` / `9:16` / `1:1` / `4:5` / `3:4` / `21:9` / `4:3` 画幅实时锁定（WYSIWYG），长边最高 4096px 且输出尺寸取偶；静帧支持 PNG / JPEG / WebP，视频支持 MP4 / WebM / GIF（WebM VP9 alpha 与 GIF 支持透明通道）；内置 5 套社媒常用尺寸一键批量导出。
- **无头 CLI（`cli/vitrine-render.mjs`）**：读取 `.vitrine.json` 工程，以隐藏 Electron 窗口复用应用内导出管线批量出图 / 出片；支持多画幅列表、多格式、透明通道、超时控制、`--json` 结构化摘要与 `--dry-run` 预检，任务完成后自动退出并清理临时文件。
- **品牌资产与开源门面**：全新应用图标（macOS `.icns`、Windows `.ico`、1024×1024 `.png`）与 GitHub 社交预览图、中英双语 `README`、Keep a Changelog 更新日志与 MIT `LICENSE`。

### Changed

- **品牌全面升级为 Vitrine · 范样橱窗**：
  - `package.json`：`name` 改为 `vitrine-mockup-studio`，`version` 升至 `1.0.0`，`build.productName` 改为 `Vitrine`，`build.appId` 改为 `app.vitrine.studio`，补充仓库 / 主页 / Issues 元数据。
  - 窗口标题、原生中文菜单、关于弹窗、帮助弹窗、顶栏品牌展示与占位贴图字样统一为 Vitrine。
- **进程间契约切换**：preload 仅通过 `contextBridge` 暴露 `window.vitrine`（类型 `VitrineBridge`），不再暴露 `window.artfan`；IPC 通道前缀改为 `vitrine:*`（9 条通道后半段保持不变）。
- **工程格式与 CLI 迁移兼容**：
  - 默认工程扩展名为 `.vitrine.json`，读取与对话框过滤器保留对旧 `.artfan.json` 的兼容。
  - 环境变量改用 `VITRINE_*`（`VITRINE_DEVTOOLS` / `VITRINE_CLI` 等，保留 `VITE_DEV_SERVER_URL`），CLI 参数改用 `--vitrine-cli*` / `--vitrine-headless`，日志前缀改为 `[vitrine-cli]`；主进程同时兼容读取旧 `ARTFAN_*` 环境变量与 `--artfan-*` 参数。
  - `cli/artfan-render.mjs` 保留为极薄兼容转发 shim（stderr 打印弃用提示后转发到 `cli/vitrine-render.mjs`）。内部 CSS 类名与变量前缀 `af-` 保持不变。
- **打包配置**：macOS 显式使用 ad-hoc 签名（`identity: "-"`、`hardenedRuntime: false`，保留 entitlements 与 `.icns` 图标）；Windows 配置 NSIS（非一键安装、可选安装目录、桌面与开始菜单快捷方式）与 portable 双目标及 `.ico` 图标；顶层产物命名模式为 `${productName}-${version}-${os}-${arch}.${ext}`。

### Fixed

本版收录了从开发验收到收口阶段定位并修复的 5 个关键缺陷（附源码级回归护栏）：

1. **P0 全场景黑屏（背景穹顶盖住 3D 主体）**：`BackdropDome` 原先使用 `transparent: true` + `depthTest: false` 并设置 `renderOrder={-1000}`，但 Three.js 的 `renderOrder` 只在各自渲染队列内排序，透明队列整体在不透明物体之后绘制，导致背景球最后画且不测深度，把整个场景盖死。现改为 `transparent: false` 留在不透明队列并最先绘制（配 `tests/render-guards.test.mjs` 护栏）。
2. **多画幅导出拉伸变形**：原先把铺满窗口的画布硬拉伸到目标导出比例，且 CLI 切换画幅后 R3F 画布 `drawing buffer` 晚一拍更新（固定等若干帧不可靠）。现通过 `.af-shell__stage` 与 `--stage-ratio` 将 3D 画布与 2D 文字层锁进同一画幅框，并在 CLI 中轮询等待「容器比例」与「画布像素缓冲比例」双双收敛到**目标画幅比例**（而非仅比对旧容器与旧画布）后再导出。
3. **文字图层预览与导出位置不一致**：DOM 预览用 `translate(..., -50%)` 以文字块垂直中心对齐锚点，导出端却用 `textBaseline = 'top'` 以顶部对齐，导致导出结果比预览低约半个文字块且旋转轴心不同。导出端现统一按 `-blockHeight / 2` 计算 `blockTop` 垂直居中，逐行基线相对 `blockTop` 排布（配 `tests/render-guards.test.mjs` 护栏）。
4. **删除素材 / 读档 / 重置时的 GPU 纹理泄漏**：`removeAsset`、`loadDocument`、`resetScene` 原先未清理对应的 Three.js 纹理与媒体缓存。现新增 `registerMediaCacheCleanup` 注册口并在 `src/main.tsx` 注入 `evictMediaTexture` / `disposeMediaCache`，删除素材驱逐单项纹理、读档与重置清空全部缓存（配 `tests/render-guards.test.mjs` 护栏）。
5. **Three.js 0.187 移除 `PCFSoftShadowMap` 导致的控制台告警**：画布原先声明 `shadows="soft"`，在 Three.js 0.187 下触发已移除常量的运行期告警。现改为 `shadows="percentage"`（PCF 百分比邻近阴影滤波），消除告警并保持柔和阴影表现。

并行品牌收口期间同步修复：

- **服饰样机贴图透明度缺口**：补齐 `src/three/apparel/utils.ts` 与 `TeeFlat.tsx` 对 `MediaPlacement.opacity` 的消费（`opacity < 1` 时开启 `transparent` 并妥善处理 `depthWrite`），使服装与数码 / 印刷 / 包装模型的贴图透明度语义一致。
- **CLI 无头模式收尾健壮性**：修复任务单缺少 `resultFile` 时拿 `undefined` 调用 `save-file-silent` 报错的问题（改为打印 `[vitrine-cli]` 提示并跳过写结果文件），并加固打包版 CLI 在渲染完成 / 结果文件落盘后通过 `app.quit()` 自动退出（不再在 macOS 上因 `window-all-closed` 默认行为而挂起）。
- **视频导出链路确定性缺陷修复（`src/export/video.ts`）**：非有限时长（`Infinity` / `NaN`）回退有限值以防 `totalFrames` 死循环；GIF 总帧数先夹在 `[1, 300]` 再反推步长，修复超长时长反而突破帧数上限的问题；修复透明 GIF 中亮色全透明像素被最近色算法误映射到不透明色（导致背景色块）的问题，对 alpha 二值化后的透明像素强制指向 `transparentIndex`；为编码器 `flush()` 与封装 `muxChain` 纳入 `AbortSignal` 与编码器错误唤醒保护，避免编码器报错但未 reject `flush` 时永久挂起；把 `addVideoTrack` / `output.start()` 纳入统一 `try/finally` 清理路径，并修复 alpha 编码入队失败与 `new VideoFrame` 抛错时的 `VideoFrame` 泄漏（真机编码验证状态见上方说明）。

[Unreleased]: https://github.com/luoboruodai/vitrine-mockup-studio/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/luoboruodai/vitrine-mockup-studio/releases/tag/v1.0.0
