# Electron 壳层说明（Vitrine · 范样橱窗）

本目录是 **Vitrine（范样橱窗）** 的桌面壳层：主进程窗口、安全基线、中文菜单与快捷键、以及渲染层通过 `window.vitrine` 调用的全部本地能力。

一句话定位：跨平台 3D 样机陈列工具 —— 深夜画廊 × 独立杂志 × 陶土工作室（`Cross-platform 3D mockup staging studio for designers.`）。

## 文件与构建产物

| 源码 | 编译产物（`tsc -p tsconfig.electron.json`） | 作用 |
|---|---|---|
| `electron/main.ts` | `dist-electron/main.js` | 主进程：窗口、菜单、IPC handler、生命周期与 CLI 自动退出 |
| `electron/preload.ts` | `dist-electron/preload.js` | preload：`contextBridge` 暴露 `window.vitrine`（**不再暴露 `window.artfan`**） |
| `electron/types.ts` | `dist-electron/types.js` | 主进程 / preload 共享的 IPC 类型、`vitrine:*` 通道常量与工程扩展名常量 |

> 因 `tsconfig.electron.json` 的 `rootDir` 为 `electron`，`electron/types.ts` 独立镜像了 `src/types/scene.ts` 中的 `SaveFileOptions` / `VitrineBridge`。修改渲染层契约时需同步此处。

## 窗口与安全基线

- 应用展示名：`Vitrine`（`APP_NAME`）/ 完整展示名 `Vitrine · 范样橱窗`（`APP_DISPLAY_NAME`，窗口标题、关于弹窗、非 macOS 帮助菜单使用）；macOS 应用菜单名为 `Vitrine`。
- 尺寸：默认 `1520×940`，最小 `1120×700`；背景 `#0c0c0e`；`show: false` + `ready-to-show` 再显示，避免白闪（CLI 无头模式保持隐藏）。
- 标题栏：
  - macOS：`titleBarStyle: 'hiddenInset'`，`trafficLightPosition: { x: 16, y: 16 }`。
  - Windows / Linux：`titleBarStyle: 'hidden'` + `titleBarOverlay: { color: '#0c0c0e', symbolColor: '#f2efe9', height: 36 }`。渲染层顶部栏需为右上角系统按钮预留约 `138px` 宽、`36px` 高的留白，并给可拖拽区域加 `-webkit-app-region: drag`。
- WebGL 性能：`enable-gpu-rasterization`、`enable-zero-copy`、`ignore-gpu-blocklist`；`backgroundThrottling: false`、`webgl: true`（保证后台/遮挡时导出帧率不掉）。
- 隔离：`contextIsolation: true`、`nodeIntegration: false`、`sandbox: false`（preload 需要 `node:` 能力，但渲染层拿不到任何 Node API）。
- 外链与导航：`setWindowOpenHandler` 一律 `deny`，仅 `https:` / `http:` / `mailto:` 交给 `shell.openExternal`；`will-navigate` 拦截离开应用自身的顶层导航；`will-attach-webview` 直接阻止。
- 生命周期：GUI 模式 `requestSingleInstanceLock()` 单实例锁（二次启动聚焦已有窗口）；CLI 无头模式绕过单实例锁，可与正在运行的 GUI 实例并存；macOS `activate` 时仅在非 CLI 模式下重建窗口；Windows / Linux 全部窗口关闭即退出，CLI 模式下 macOS 全部窗口关闭同样退出。
- 加载：开发态读取 `process.env.VITE_DEV_SERVER_URL`（变量名保持不变），仅当 `VITRINE_DEVTOOLS=1` 时自动打开分离式 DevTools；生产态 `loadFile(dist/index.html)`。

## 环境变量

| 环境变量 | 作用 | 兼容说明 |
|---|---|---|
| `VITE_DEV_SERVER_URL` | 开发态 Vite Dev Server 地址 | 变量名保持不变 |
| `VITRINE_DEVTOOLS` | 设为 `1` 时开发态自动打开分离式 DevTools | 旧 `ARTFAN_DEVTOOLS` 已更名为此 |
| `VITRINE_CLI` | 设为 `1` 进入 CLI 无头渲染上下文 | 兼容旧 `ARTFAN_CLI=1` |
| `VITRINE_HEADLESS` | 设为 `1` 标记无头模式（需同时提供任务单路径才进入 CLI） | 兼容旧 `ARTFAN_HEADLESS` |
| `VITRINE_CLI_JOB` | CLI 任务单 JSON 路径 | 兼容旧 `ARTFAN_CLI_JOB` |
| `VITRINE_CLI_RESULT` | CLI 结果 JSON 路径 | 兼容旧 `ARTFAN_CLI_RESULT` |
| `VITRINE_CLI_PROJECT` | 工程文件路径（由 CLI 脚本注入） | 兼容旧 `ARTFAN_CLI_PROJECT` |
| `VITRINE_CLI_OUT` | 输出目录（由 CLI 脚本注入） | 兼容旧 `ARTFAN_CLI_OUT` |
| `VITRINE_RENDERER_QUERY` | 覆盖加载页面时附加的查询参数（默认 `cli=1&job=<encoded>`） | 兼容旧 `ARTFAN_RENDERER_QUERY` |

所有 CLI 相关环境变量与参数均**优先读取 `VITRINE_*` / `--vitrine-*`**，仅在未提供新名时回退读取旧名，老脚本可平滑迁移。

## IPC 契约（对应 CONTRACTS §3.8）

所有请求均为 `ipcMain.handle` / `ipcRenderer.invoke`（Promise 风格）。渲染层请只调用 `window.vitrine.*`，不要直接碰 `ipcRenderer`。

| 通道 | 方向 | 入参 | 返回 | `window.vitrine` 方法 |
|---|---|---|---|---|
| `vitrine:save-file` | R → M | `SaveFileOptions` `{ defaultPath, filters, dataBase64 }` | `{ canceled, filePath? }` | `saveFile(opts)` |
| `vitrine:open-media` | R → M | 无 | `{ canceled, files: { name, path, size }[] }` | `openMediaFiles()` |
| `vitrine:read-data-url` | R → M | `filePath: string` | `data:<mime>;base64,...` | `readFileAsDataUrl(filePath)` |
| `vitrine:save-project` | R → M | `{ json, suggestedName }` | `{ canceled, filePath? }` | `saveProject(json, suggestedName)` |
| `vitrine:open-project` | R → M | 无 | `{ canceled, filePath?, json? }` | `openProject()` |
| `vitrine:reveal` | R → M | `filePath: string` | `void` | `revealInFolder(filePath)` |
| `vitrine:app-info` | R → M | 无 | `{ version, platform, arch }` | `getAppInfo()` |
| `vitrine:save-file-silent` | R → M | `{ filePath, dataBase64 }` | `{ filePath, bytesWritten }` | `saveFileSilent(opts)`（CLI 批量导出用） |
| `vitrine:menu` | M → R | `actionId: string`（`webContents.send` 推送） | — | `onMenuAction(cb)` 返回取消订阅函数 |

补充说明：

- `save-file` / `save-file-silent` 的 `dataBase64` 支持纯 base64、`data:*;base64,...` 前缀、含换行的 base64、base64url，以及经结构化克隆传入的 `Uint8Array`。主进程会先做合法性校验（非法数据直接抛错，不会在磁盘留下半截文件），再按 3 MiB 字符分块解码写盘，每块之间 `setImmediate` 让出事件循环，避免 4K 图或长视频导出时主进程卡死。
- `read-data-url` 按扩展名推断 MIME（png/jpg/jpeg/webp/gif/svg/avif/bmp/ico/tiff/mp4/m4v/webm/mov/ogv/json/txt/css/html/pdf，未知回退 `application/octet-stream`），并按 1.5 MiB 分块编码。
- `open-media` 过滤器：`png / jpg / jpeg / webp / gif / svg / avif / mp4 / webm / mov`（另提供「图片」「视频」「所有文件」分组），支持多选，自动附带文件字节数。
- 工程扩展名常量定义于 `electron/types.ts`：`PROJECT_EXT = '.vitrine.json'`、`LEGACY_PROJECT_EXT = '.artfan.json'`。
  - `open-project` 过滤器为 `['vitrine.json', 'artfan.json', 'json']`（另附「所有文件」），向后兼容旧 `.artfan.json` 工程。
  - `save-project` 过滤器为 `['vitrine.json', 'artfan.json', 'json']`；默认保存名使用 `.vitrine.json`（旧 `.artfan.json` 建议名会规范化为 `.vitrine.json`）；若用户另存时未输入 `.json` 后缀会自动补齐 `.vitrine.json`。
- `save-file-silent` 会自动递归创建父目录，专为 `cli/vitrine-render.mjs` 批量出图/出片设计，不弹任何对话框。

## 菜单与快捷键（`vitrine:menu` 动作 ID）

菜单动作 ID 保持不变：`open-project` `save-project` `export` `toggle-hud` `toggle-play` `undo` `redo` `open-help`。

| 菜单路径 | 快捷键 | `actionId` |
|---|---|---|
| 文件 → 打开工程… | `CmdOrCtrl+O` | `open-project` |
| 文件 → 保存工程… | `CmdOrCtrl+S` | `save-project` |
| 文件 → 导出作品… | `CmdOrCtrl+E` | `export` |
| 编辑 → 撤销 | `CmdOrCtrl+Z` | `undo` |
| 编辑 → 重做 | `Shift+CmdOrCtrl+Z` | `redo` |
| 视图 → 播放 / 暂停 | `Space` | `toggle-play` |
| 视图 → 显示 / 隐藏 HUD | `CmdOrCtrl+Shift+H` | `toggle-hud` |
| 帮助 → 快捷键与使用帮助 | `CmdOrCtrl+/` | `open-help` |

视图菜单另含：实际大小 / 放大 / 缩小、重新加载、切换开发者工具（macOS `Alt+Command+I`，Windows `Ctrl+Shift+I`）、切换全屏。CLI 无头模式不构建原生菜单。

**两个需要渲染层注意的交互细节：**

1. **空格不会吞掉输入**：macOS 的 `NSMenu` 会忽略 `registerAccelerator: false`，若把 `Space` 注册为原生菜单加速键，用户在所有 `<input>` / `<textarea>` 里都无法输入空格。因此本壳层改为：菜单项仅展示快捷键，真正的空格监听放在 `preload.ts`（捕获阶段，焦点不在 `INPUT` / `TEXTAREA` / `SELECT` / `contentEditable` 时才 `preventDefault()` 并派发 `toggle-play`）。**渲染层不要再自行绑定 Space**，否则会一次按键触发两次播放/暂停。
2. **撤销 / 重做与文本编辑**：`CmdOrCtrl+Z` / `Shift+CmdOrCtrl+Z` 由菜单捕获后转发给渲染层。渲染层在处理 `undo` / `redo` 时应先判断 `document.activeElement` 是否为输入框或 `contentEditable`，若是则执行 `document.execCommand('undo' | 'redo')`，否则再回退场景历史栈。

## CLI 无头模式与自动退出

CLI 脚本（`cli/vitrine-render.mjs`，`npm run cli` 入口）通过以下参数 / 环境变量启动主进程：

- 命令行参数（优先）：`--vitrine-cli=1`、`--vitrine-cli-job=<任务单路径>`、`--vitrine-cli-result=<结果文件路径>`、`--vitrine-headless=1`；同时兼容旧 `--artfan-cli=1` / `--artfan-cli-job=` / `--artfan-cli-result=` / `--artfan-headless=1`（裸 `--vitrine-cli` / `--vitrine-headless` 同样可识别）。
- 环境变量（优先）：`VITRINE_CLI=1`、`VITRINE_HEADLESS=1`、`VITRINE_CLI_JOB`、`VITRINE_CLI_RESULT`、`VITRINE_CLI_PROJECT`、`VITRINE_CLI_OUT`、`VITRINE_RENDERER_QUERY`，兼容旧 `ARTFAN_CLI*` 等变量。
- 页面查询参数：`?cli=1&job=<encoded>`（若设置了 `VITRINE_RENDERER_QUERY` 则使用其值），与既有渲染层协议保持一致。
- 主进程将渲染层 `[vitrine-cli]`（及旧 `[artfan-cli]`）日志透传到 stdout / stderr，自身日志前缀统一为 `[vitrine-cli]`。

**自动退出机制（修复打包版 CLI 跑完不退出）**：

1. 渲染层通过 `vitrine:save-file-silent` 写出结果文件时，主进程在**写完并关闭文件句柄后**识别到该路径属于 CLI 结果路径（来自 `--vitrine-cli-result` / `VITRINE_CLI_RESULT`、旧参数/变量，或任务单 JSON 的 `resultFile`），延时 50ms 调用 `app.quit()`（结果含 `ok: false` 时以退出码 1 退出）。
2. 同时监听渲染进程控制台通知：收到 `[vitrine-cli] ... 全部完成`（兼容旧前缀）时调度 `app.quit()`；收到失败日志时先给渲染层最多 1.5s 写回失败 `resultFile`，仍未退出则以退出码 1 强制收尾。
3. `app.quit()` 前会移除可能拦截的 `before-quit` / 窗口 `close` 监听器并销毁全部窗口，`window-all-closed` 在 macOS 的 CLI 模式下也强制 `app.quit()`；若 2s 内仍未完成退出，看门狗调用 `app.exit(code)` 兜底，确保进程绝不无限挂起。
4. 与 `cli/*.mjs` 的结果文件轮询约定完全兼容：结果文件已完整落盘后才触发退出，外部脚本轮询命中或 `child.on('exit')` 检测到 `resultFile` 存在均可正常读到结果并清理临时文件。

## 打包注意事项（electron-builder `package.json#build`）

- `productName`: `Vitrine`，`appId`: `app.vitrine.studio`，`copyright` 更新至 2026。
- `artifactName`: `${productName}-${version}-${os}-${arch}.${ext}`，确保 mac arm64/x64 与 win x64 等多个包同名冲突不会发生，便于 GitHub Release 区分全部产物。
- 图标：`mac.icon` 指向 `build/icon.icns`，`win.icon` 指向 `build/icon.ico`（均位于 `buildResources` 目录下）。若重新设计图标，需先由 `build/icon.svg` 栅格化生成 `.icns` / `.ico`（electron-builder 不直接读取 SVG）。

### macOS（ad-hoc 签名）

- `build.mac.category` 保持 `public.app-category.graphics-design`；目标格式 `dmg` / `zip`（`dist:mac` 同时构建 `arm64` 与 `x64`）。
- `identity: "-"`：**显式使用 ad-hoc 签名**（本机无 Apple 开发者证书 `0 valid identities`），避免 Apple Silicon 上未签名/残签包报「已损坏」无法启动。
- `hardenedRuntime: false`：ad-hoc 签名下不要开启 Hardened Runtime。
- `entitlements` 与 `entitlementsInherit` 均保留指向 `build/entitlements.mac.plist`（包含 Electron 必需的 `allow-jit`、`allow-unsigned-executable-memory`、`allow-dyld-environment-variables`、`disable-library-validation` 及文件对话框读写、本地网络权限；**不要**开启 `com.apple.security.app-sandbox`）。
- **Gatekeeper 隔离属性处理**：ad-hoc 签名不能免除从网上下载/隔空投送带来的 quarantine 隔离提示，首次打开若提示无法验证开发者：
  1. 在「应用程序」中**右键点击 App → 打开**，在弹窗中再点「打开」；或
  2. 系统设置 → 隐私与安全性 → 底部「仍要打开」；或
  3. 终端执行：
     ```bash
     xattr -dr com.apple.quarantine "/Applications/Vitrine.app"
     ```

### Windows（NSIS 安装包 + portable 单文件版）

- `build.win.icon` 为 `build/icon.ico`；`target` 含 `nsis` 与 `portable`。
- `nsis` 配置：`oneClick: false`、`allowToChangeInstallationDirectory: true`（向导式安装且可改安装目录）、`perMachine: false`（仅当前用户安装，无需管理员提权）、`createDesktopShortcut: true`、`createStartMenuShortcut: true`、`shortcutName: "Vitrine"`。
- **未签名包的 SmartScreen 处理**：首次运行可能弹出蓝色「Windows 已保护你的电脑」窗口，点击「**更多信息**」→「**仍要运行**」即可。若需彻底消除提示，需购买 OV/EV 代码签名证书并在 `build.win` 配置 `certificateFile` / `certificateSubjectName`。
- Windows 上使用了 `titleBarOverlay` 自绘深色标题栏，请确保渲染层顶部胶囊栏不遮挡右上角最小化/最大化/关闭按钮区域（约 `138×36px`）。
