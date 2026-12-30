# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Planned

- Apple Developer ID 正式签名与公证（notarization）、Windows 代码签名与自动更新（详见 README「路线图」）。

## [1.2.0] - 2026-12-30

### Added

- **新增 4 款原创实体样机（总数 37 → 41）**：超薄 LED 灯箱 `print-lightbox`（默认哑黑铝边框，含背光亮度、面板仰角与防眩光覆面）、三联装裱海报 `print-poster-triptych`（三联独立画面、框条与卡纸衬边、联间净距与扇形内扣）、八边封自立咖啡袋 `pack-coffee-pouch`（正背面贴图、袋身饱满度、封口与排气阀）、外带咖啡纸杯 `pack-paper-cup`（杯身与杯套双环绕贴图、纸感与杯盖款式），均接入样机注册表并配专属列表剪影。
- **逐型号自适应取景**：新增 `src/three/stage/framing.ts`，按 41 款样机的真实几何包络与当前画幅计算安全机位，主体占画幅约 65–82%，平放纸品自动采用俯视角、带键盘设备保留屏幕与键盘净空；新增 `autoFrame` 状态标记，仅在新建、换型、排版或自动态切换画幅时重构图，用户手动机位与外部工程文件不被覆盖。
- **新增影棚与预览回归测试 `tests/studio-guards.test.mjs`**（5 项）：覆盖替换陈设不改动手动机位、切换主产品重新构图、透明导出按格式门控、选中角标独立渲染层、全型号横竖画幅机位有限性。

### Changed

- **默认启动即为商业摄影级柔光影棚**：默认环境改为 `studio-soft`（强度 1.15），连续渐变影棚天穹配羽化柔光箱、条形补光、轮廓条光与负补光黑旗；默认背景改为浅暖灰线性渐变（`#e4e1da → #969491`，145°），降低噪点（0.008）、暗角（0.14）与辉光（0.06），接触阴影改为 `shadowOpacity 0.45 / shadowBlur 2.4`。
- **画布避开操作面板**：编辑态下画幅框与 2D 文字层一起等比缩放进左右侧栏与顶底栏之间的可用区域，展开高级时间轴时自动预留高度；展示模式与无头 CLI 仍使用完整视口。
- **界面减法（依据 `kubai-design-tips`）**：移除右侧检查器中重复的「切换样机模型」下拉与空泛型号描述，未选中对象时直接列出场景已有样机供选择；构图辅助线由常驻三按钮工具条收进顶栏单个折叠菜单；画幅切换改为带比例图示与目标像素尺寸的暗色浮层（支持键盘、外点关闭、Esc 与边缘避让）；导出进行中点击导出按钮可重新打开进度视图。
- **选中提示降噪**：地面大号酸柠选择环改为 1px 中性灰四角细括线，且独占渲染层 `STAGE_LAYER_CUE`，不进入接触阴影与地面反射，导出画面自动隐藏。

### Fixed

- **修复播放时屏幕出现阶梯状黑块与密纹**：屏幕显示面与黑色边框间距仅 0.001cm，转动视角时发生深度冲突；9 台数码设备统一保留 0.025cm 真实净距并修正屏幕 UV，同时降低屏幕清漆与环境反射强度、接入 `MediaPlacement.opacity`，未贴图时显示原创柔光屏保而非纯黑。
- **修复渐变背景割裂地平线与地面黑纱**：`ContactShadows` 离屏渲染继承全局 `clearAlpha=1`，把整张平面清成不透明黑纱；现统一 `clearAlpha=0`，非透明背景由背景球写满 alpha，仅保留真实接触投影。
- **修复切换样机后地面残留旧选中角标**：选中角标此前与接触阴影共用 layer 1 被烘进阴影贴图，现改为独立层 `STAGE_LAYER_CUE` 仅主相机渲染。
- **修复动态预设中产品不随动画运动**：`applyPreset` 重新分配对象 ID 时未同步重写 `timeline.simple.startPoses / endPoses` 与对象、文字关键帧轨道引用，现统一重映射并复位播放头与播放态。
- **修复有主产品时替换展台重置手动机位**：替换 `set-*` 陈设不再触发重新构图，保留用户手动机位与 `autoFrame` 状态。
- **修复 MP4 / JPEG 勾选透明导出丢失影棚背景**：按导出格式计算有效透明状态，仅 PNG / WebP 静帧与 WebM 视频启用透明通道，MP4 与 JPEG 按界面提示忽略该选项并保留完整影棚。
- **修复渐变色标与滑块交互**：颜色输入改为提交制并修复 Esc 误提交旧草稿，滑块 scrub 值不再泄漏到键盘态，轨道两侧留出 10px 防止滑块端点被裁切；背景取色合并重复入口，环境作背景与背景模式切换不再互相冲突。
- **修复 `package-lock.json` 元数据漂移**：同步包名为 `vitrine-mockup-studio` 与当前版本号。

> **验证边界说明**：Windows 版本未在真实 Windows 硬件上运行验证；macOS 安装包仍为 ad-hoc 签名、未经 Apple 公证，Windows 安装包未做代码签名。

## [1.1.0] - 2026-12-29

### Changed

- **点击样机默认改为切换而非叠加**：点击左侧样机卡片默认对当前选中主样机执行原地切换（无选中对象时退化为添加），不再每次点击都向画布中央叠加新对象；只有点击显式 `+`（添加到场景）次级入口才新增对象。原地切换保留原对象 `id`、数组位置、变换、可见性与自定义名称，贴图按「同槽位 ID → 同类型兼容槽位中宽高比最接近者」迁移，避免对象 `id` 变化导致时间轴轨道失联或换壳丢图。`set-*` 类 0 槽位展台点击时只替换场景中已有的 `set-*` 对象（若无则追加），不替换带图主产品。
- **切换样机自动取景**：切换到外形尺度差异较大的模型时，相机按目标模型的推荐取景距离（`focusDistance`）同步调整 `position` / `target`（对准模型视觉中心、保留当前观察方向），不再停留在旧模型机位导致模型飞出画面或相机贴近表面。
- **界面按 `kubai-design-tips` 全面精修**：统一数字读数等宽（`tabular-nums`）、按钮按压与悬停微动效、键盘焦点环、分段控件与 Modal 开合动效；优化主壳层布局节奏、侧栏样机卡信息层级与槽位宽高比可读性、检查器与媒体槽位分组、工具提示快捷键键帽与中文排版细节，收敛「AI 味」样式堆砌，保留「深夜画廊 × 独立杂志 × 陶土工作室」色彩基调与 `af-` 类名契约。

### Added

- **多样机一键排版**：场景包含 2 个及以上样机对象时，图层面板提供一键排版操作（并排 / 错落 / 扇形展开等布局），用于整理显式添加的多设备组合，无需手动逐个输入坐标。
- **全局 `⌘V` / `Ctrl+V` 粘贴素材**：支持把剪贴板中的图片/视频直接粘贴到当前目标槽位（优先最近聚焦的媒体槽位，其次选中样机主槽位），自动跳过输入框、弹窗与导出进行中的场景，并给出粘贴结果提示。
- **静帧「复制到剪贴板」**：导出弹窗在静态图模式下新增「复制到剪贴板」按钮，将当前预览渲染为 PNG 写入系统剪贴板（复用导出前素材就绪门禁），成功后可在外部直接 `⌘V` 粘贴。
- **素材主色提取配色**：支持从当前样机绑定的图片素材中提取主色/调色板，一键生成与画面协调的纯色或渐变背景色标，减少手动配色成本。
- **用户预设持久化**：「我的预设」从仅保存在内存改为本地持久化存储（`localStorage`，含容量异常保护），重启或刷新应用后仍保留用户保存的场景预设。
- **点击切换回归测试**：新增 `tests/switch-mockup.test.mjs`（基于 Node 原生 `node:test` 与 Vite `ssrLoadModule` 加载 `useSceneStore`），覆盖切换不增对象、保留对象 `id`/位置/变换/自定义名称、贴图按槽位与宽高比迁移、`set-*` 展台规则、显式添加与跨尺度模型切换自动取景等行为断言。

### Fixed

- **修复窗口拖入文件「假导入」**：修复窗口级拖放蒙层在放下文件后只弹出「已导入」提示、却从未调用素材入库导致素材库为空的问题；拖入文件现在真实写入素材库并应用到当前目标槽位，拖放提示文案同步说明落点。
- **修复社媒批量导出「假成功」**：修复社媒全套尺寸批量导出未检查保存结果返回值、用户在系统保存框中点击「取消」也计入成功并弹出「已全部导出」提示的问题；现按实际保存结果计数并如实提示成功与取消/失败数量，支持按需选择导出的画幅范围。
- **修复时间轴遮挡问题**：调整时间轴外壳与面板的层级、展开高度和布局边界，修复时间轴在展开或收起状态下遮挡画布控件与操作区域的问题。

> **验证边界说明**：本条目仅陈述本轮代码与测试用例改动内容，不构成测试通过或真机验收结论；其中 `tests/switch-mockup.test.mjs` 按跨席位契约目标状态编写，实际执行结果以主控合并后统一运行测试套件为准。Windows 版本未在真实 Windows 硬件上运行验证；macOS 安装包仍为 ad-hoc 签名、未经 Apple 公证（首次打开需右键「打开」或执行 `xattr -cr /Applications/Vitrine.app`），Windows 安装包未做代码签名（SmartScreen 提示需点「更多信息 → 仍要运行」）。`⌘V` 粘贴与「复制到剪贴板」依赖运行环境的剪贴板 API 与权限授予情况；视频导出仍依赖运行环境的 WebCodecs 编码能力，以应用内实时探测结果为准。

## [1.0.1] - 2026-12-29

### Fixed

- **启动即被全屏拖拽遮罩覆盖、无法进入主界面（P0）**：根因为 `DropOverlay` 将 `useFileDrop` 返回的 `{ dragging }` 对象直接当作布尔值使用，对象恒为 truthy 导致遮罩常驻。现改为正确解构拖拽布尔状态，遮罩仅在真实拖入文件时显示。
- **拖拽状态可能无法复位**：修复文件拖出窗口或松手于窗口外时拖拽状态可能残留的问题，新增 Esc 键取消拖拽状态，以及无 `dragover` 事件时的超时自动复位机制。
- **视频贴图首帧可能黑屏**：修复视频贴图首帧可能黑屏的问题，纹理就绪判定等待 `loadeddata` / `canplay` 事件且 `readyState >= 2` 后再标记就绪，并对首帧时间做安全偏移。
- **导出视频时视频贴图冻结在起始帧**：导出逐帧渲染前，将视频贴图精确 seek 到对应时间轴时刻（先暂停自由播放，并按视频时长取模同步循环进度），等待 `seeked` 解码完成后再抓帧；解码失败立即中止导出，seek 超时允许一次有界重试、仍超时则中止导出，不再静默产出冻结在起始帧或解码失败的画面。
- **新增导出前素材就绪门禁**：静帧导出、视频导出与无头 CLI 导出前，先等待素材进入就绪或失败终态；素材加载失败（如本地文件被 macOS 隐私权限拦截、编码不受支持或文件损坏、加载超时）或等待超时时，明确报出素材名称与失败原因；任一视频素材失败或全部被引用素材失败时中止导出，仅部分图片素材失败时给出警告后继续导出，不再静默导出空白样机。门禁与逐帧视频同步均只统计当前可见对象引用的素材，隐藏对象（`visible: false`）的素材不纳入；等待超时出口会为仍未就绪且无失败记录的素材补记超时原因，避免漏报。
- **素材面板加载失败提示**：素材面板为加载失败的素材显示警示徽标，悬停徽标可查看具体失败原因（本地文件读取受限、编码不受支持或文件损坏、加载超时等），失败状态随素材加载结果更新。
- **窗口状态恢复时标题栏可能落在屏幕外**：恢复上次保存的窗口位置前，先校验窗口在至少一个现存显示器的工作区内露出足够的标题栏可拖拽条带（窗口顶部 40px 中段与目标工作区横向重叠 ≥120px、纵向重叠 ≥24px，兼容多屏负坐标），不满足时回退居中显示；窗口尺寸按目标显示器工作区（优先窗口中心所在屏，其次重叠面积最大屏，回退主屏）的可用宽高限幅，避免窗口与标题栏超出屏幕工作区。
- **视频元数据探测跨域设置收紧**：视频元数据探测（`probeVideo`）仅在 `http(s)` 地址下设置 `crossOrigin = 'anonymous'`；在原先已排除 `file:` 的基础上，本轮新增排除 `data:` 与 `blob:` 协议（图片与视频纹理加载原先即仅对 `http(s)` 设置 `crossOrigin`，本轮未改动该赋值逻辑）。

### Changed

- **默认窗口尺寸自适应与记忆**：默认窗口尺寸由硬编码 `1520×940` 改为按主显示器工作区自适应（约 82%×84%，上限 1440×900）并居中显示，同时记忆上次的窗口尺寸与位置。
- **拖拽导入提示轻量化**：拖拽导入提示由全屏模糊黑幕改为居中紧凑卡片，导入过程中主界面保持可见，不再遮挡工作区。

> **验证边界说明**：本条目仅陈述本轮代码改动内容，不构成测试或真机验收结论；Windows 版本未在真实 Windows 硬件上运行验证；macOS 安装包仍为 ad-hoc 签名、未经 Apple 公证，Windows 安装包未做代码签名。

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

[Unreleased]: https://github.com/luoboruodai/vitrine-mockup-studio/compare/v1.2.0...HEAD
[1.2.0]: https://github.com/luoboruodai/vitrine-mockup-studio/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/luoboruodai/vitrine-mockup-studio/compare/v1.0.1...v1.1.0
[1.0.1]: https://github.com/luoboruodai/vitrine-mockup-studio/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/luoboruodai/vitrine-mockup-studio/releases/tag/v1.0.0
