# Vitrine 1.1.0 竞品与开源样机工具调研报告（R1 · competitive-research）

> - 席位：`R1`（Wave 1 只读调研）。本报告是 R1 唯一写入的文件。
> - 调研日期：2026-12-29（GitHub 星数、`pushed_at` 均为当日查询快照，后续会变动）。
> - 约束遵守：全程只读。未修改任何其他文件，未写任何临时文件到磁盘（`curl` / `fetch` 均管道或内存流式处理），未运行 `npm run build` / `npm test` / `node --test` / `electron`，未执行 `git commit` / `git push`。
> - 证据分级标注（全文统一）：
>   - **[页面/文档已核]**：URL 实测 HTTP 200，并读取到官网正文、官方帮助教程正文或官方文档正文。
>   - **[代码已核]**：直接读取了线上公开前端 JS 构建产物片段（SuperOPC / Shots.so）或开源仓库源文件（`screenshot.rocks`），结论有具体代码片段支撑；属于静态代码证据，未在运行时逐一点击验证。
>   - **[README 已核]**：来自 GitHub 官方仓库 README 明确陈述的功能，未逐行审阅实现源码、未本地跑通。
>   - **[未实测/不可达]**：只能核实状态（跳转、拦截、死站、登录墙、未找到），不引用任何未核实的功能细节。

---

## 一、调研对象清单

只列出本次真实请求或检索到的对象与真实链接。共 **24 个具名条目**（22 个目标/补充对象 + 2 个 GitHub 同名歧义排除项）。其中 **19 个拿到了功能级证据**，**3 个指定目标（Screely、Smartmockups、「Mockup (by Rotato)」）只核实到异常/停运/未找到状态**，**2 个为 GitHub 同名线框工具排除项**。

### A. 网页类（9 个）

| # | 名称 | 类型 | 链接（本次实测） | 一句话特点（仅限已核实内容） | 可达性与证据级别 |
| --- | --- | --- | --- | --- | --- |
| 1 | SuperOPC | 网页 3D 样机与关键帧动画工作室 | https://mockup.superopc.app/ | 以「当前样机实例」为中心的浏览器 3D 样机工作台：设备选择器点选型号即**原位替换当前实例型号**（点当前项只关面板），拖入/粘贴素材直接替换当前贴图面的媒体，带快捷视角、场景化焦段指南、构图辅助线与本地草稿恢复。 | 首页 HTTP 200（静态壳），BFS 抓取 32 个懒加载 JS chunk（约 3.75MB，主程序 chunk `static/chunks/25g_k1gqzud8o.js` 约 1.24MB）；794 个 `studio.*` 中英文案键、事件处理与 `onSelectDevice` 回调 **[代码已核]**；未浏览器实操 |
| 2 | Shots（Shots.so） | 网页截图样机 + 社媒/应用商店图与视频工作台 | https://shots.so/ | 以 Slide（分页）为组织单位的样机/动效工具：`⌘V` 粘贴通过 `autoplace` 自动补默认样机并按空媒体槽位顺序填充，背景有从图片/视频提取调色板生成的 10 种「Magic backgrounds」，导出面板直接带 `Copy to clipboard` 和当前/全部范围切换。 | 首页 HTTP 200（营销文案与 FAQ 完整可读 **[页面已核]**）；抓取 45 个前端 chunk（约 5.19MB）核验 `autoplace`、快捷键表、取色与复制代码 **[代码已核]**；未点进编辑器实操 |
| 3 | Mockuuups Studio | 海量模板库型样机平台（Web + 桌面 App + 设计软件插件 + API） | https://mockuuups.studio/ （另核 `/mockup-generator/`、`/download/`、`/create/iphone-18-pro-perspective-right/`、`/sizes/`、`/help/`） | 5,300+ 场景模板，导入一次即「自动插入并缩放」套用到整个模板画廊数百个预览供用户挑选；同一机型把 Front / Isometric / Perspective 等不同角度做成独立模板变体（iPhone 18 Pro 有 31 个角度）；支持 `Cmd/Ctrl+O` 导入、裁剪、左上角显示推荐屏幕尺寸。 | 各公开页 HTTP 200 **[页面已核]**；帮助中心 7 篇文章正文已读，其中导出/导入文章标注「Last updated on December 2021」，时效边界见第五节 |
| 4 | Mockup.new（Mockuuups 旗下免费工具，调研中从其官网链接发现） | 单页极速样机生成器 | https://mockup.new/ | 把「任意位置拖入 / `Ctrl + V` 粘贴按钮 / Try a sample 示例图」做成零登录单屏入口，文案强调「100% 在浏览器内完成」，用示例图消除空态门槛。 | HTTP 200，首页文案与按钮已提取 **[页面已核]**；未实际上传图点导出 |
| 5 | Previewed | App 商店图与 3D 样机/动画工具（Web） | https://previewed.app/ 、https://previewed.app/mockups/3d/images/ | 面向 App Store / Google Play 截图、2D 卡片、3D 快照与 3D 视频的模板工具；支持文本/图片/尺寸/颜色与透明通道、拖拽定位，导出 JPEG/PNG/MP4；免费版限 720p 2D 导出，1080p+/3D/视频导出绑定付费档位。 | 首页与 3D mockups 页 HTTP 200 **[页面已核]**；全部特点来自官网正文与定价表文案，**编辑器需账号，未实测** |
| 6 | Screely | 历史上的截图美化网页工具 | https://screely.com/ | **当前域名返回主机商 Plesk 默认占位页（`<title>Domain Default page</title>`），样机产品本身不可用**。本次未取得任何 Screely 编辑器功能证据，不写其历史功能为已核实结论。 | HTTP 200 但为 `assets.plesk.com` 默认页 **[不可达/非产品页]**；Wayback API 查询返回 Internet Archive「Temporarily Offline」，见第五节 |
| 7 | Smartmockups（并入 Canva） | 实物/包装模板样机工具（已并入 Canva） | https://smartmockups.com/ 、https://www.canva.com/mockups/ 、https://help.smartmockups.com/ | `smartmockups.com` 已重定向到 `canva.com/mockups/`，原独立帮助站重定向到带 `smartmockups-sunsetted` 字样的地址（现返回 404）。独立站停运并入 Canva 可确认，**Canva 编辑器因人机验证未实测，不引用具体功能**。 | `smartmockups.com` → `canva.com/mockups/` 返回 HTTP 200 但为 `Client Challenge` 页；`help.smartmockups.com` → `public.canva.site/smartmockups-sunsetted` 返回 HTTP 404 **[异常可达，未实测功能]** |
| 8 | Artboard Studio | 在线 2D/3D 模板样机与视频编辑 + Figma/Express 插件 | https://artboard.studio/ 、https://artboard.studio/editor 、https://app.artboard.studio/ | 5,000+ 设备/服饰/包装/印刷/品牌模板，支持图/视频贴到样机表面、调背景，图片导出 PNG/JPEG/WebP、视频导出 MP4/WebM；另有 AI 提示词生成样机、Figma 插件（官网链接指向 Figma Community 插件页）与 Adobe Express 插件；新版编辑器名为 Artboard Neo 且需登录。 | 官网 HTTP 200 **[页面已核]**；`/editor` 302 跳 `/editor/sign-in?...`（HTTP 200 登录页），旧版 `app.artboard.studio/` 返回 SPA 壳标题，**编辑器内部未实测** |
| 9 | Pacdora | 包装 3D 样机 + 刀模（Dieline）生成平台 | https://www.pacdora.com/ 、https://www.pacdora.com/tools/mockup-generator | 包装刀模参数化（长宽尺寸、材料、纸张厚度）生成可印刷刀模，叠加 3D 样机库（5,000+ 样机、3,000+ 刀模）；流程明确分三步「1 选样机 → 2 上传图并调角度/背景/颜色/图层 → 3 导出 4K JPG/PNG、MP4 或分享链接」。 | 首页与工具页 HTTP 200 **[页面已核]**；3D 建模编辑器内部未登录实测 |

### B. 桌面 / 3D 类（5 个）

| # | 名称 | 类型 | 链接（本次实测） | 一句话特点（仅限已核实内容） | 可达性与证据级别 |
| --- | --- | --- | --- | --- | --- |
| 10 | Rotato（Mac 桌面端 + Web 版） | 专业 3D 样机与动画工具（Mac DMG 离线优先 + 浏览器版含 Windows） | https://rotato.app/ 、https://rotato.app/features 、https://rotato.app/download 、https://rotato.app/mockups 、https://app.rotato.app/ | 严格区分「换型号」与「加设备」：检查器 `Replace Device`（`Shift+⌘+R`）保留屏幕画面只换硬件，场景级 `Devices` 列表的 `Add` / `Duplicate Device`（`⌘D`、Option 拖箭头）才增加设备并有一键布局按钮；支持品牌色提取背景、Clay/Generic/Universal 模式、多图批量渲染到指定文件夹、关键帧跳播演示模式、屏幕尺寸一键复制为文本/SVG/Figma frame。 | 官网各页与 `app.rotato.app` 均 HTTP 200 **[页面已核]**；官方帮助中心（`rotato.app/help/...`）本次逐篇读取了 **25 篇教程正文**（`quick-start`、`replace-device`、`multiple-devices`、`dupliate-device`、`clipboard-mockups`、`import-image`、`multiple-displays`、`device-poses`、`scene-background`、`camera-control`、`command-palette`、`device-list`、`batch-rendering`、`render-resolution`、`rotato-cli`、`snapshot`、`screen-size`、`device-gizmo-snapping`、`replace-screen-clip` 等）**[文档已核]**；Mac DMG 未安装、Web 编辑器未点入实操 |
| 11 | Rotato CLI 与 Agent / MCP 支持 | 桌面样机工具的命令行与 AI Agent 接口 | https://rotato.app/help/rotato-cli （帮助索引另列 `/help/agent-control`：Create videos and stills with AI and MCP） | 通过菜单 `Rotato > Install CLI…` 安装 `rotato` CLI（`rotato --version` / `rotato --help` / `rotato skill show` 给 AI agent 输出技能说明），支持从已保存工程自动批量渲染并明确提示「原工程保留、生成文件写到新路径」。 | 教程页 HTTP 200 **[文档已核]**；CLI 二进制未安装运行；`/help/agent-control` 仅核实到官方 `/help` 索引中的标题、摘要与链接，正文未展开抓取 |
| 12 | 「Mockup (by Rotato)」（任务书指定名称的核查项） | 命名核查（非已确认产品） | 候选域 https://mockup.rotato.app/ ；检索 `https://itunes.apple.com/search?term=Rotato&entity=software&country=us` 与 `term=Morten+Just` | **未核实到 Rotato 旗下名为「Mockup」的独立应用**。`mockup.rotato.app` 连接失败（HTTP 000）；iTunes Search API 按 `Rotato` / `Morten Just` 检索未返回其名下该应用（Rotato 走自有官网 DMG 分发）。Rotato 官网另有免费工具 **Rotato Converter**（把 HEVC With Alpha 转成 WebM，见 `/features` 正文）。 | **[未找到/不可达]**；不编造独立「Mockup」产品的功能，Rotato 本体以 #10 为准 |
| 13 | Blender 官方手册中的样机工作流基础（相机视图 / 取景框 / 撤销） | 通用开源 3D 套件官方文档 | https://docs.blender.org/manual/en/latest/editors/3dview/navigate/camera_view.html 、https://docs.blender.org/manual/en/latest/interface/undo_redo.html （`https://www.blender.org/` 首页 curl 返回 403） | 官方手册（Blender 5.3 Manual）确认：`Numpad0` 进出活动相机视角（再按一次回原视角）、`Ctrl+Numpad0` 把选中物体设为活动相机、`Home`（Frame Camera Bounds）将相机框居中并缩放到可用视口内、`Zoom Camera 1:1` 按输出像素 1:1 检查、多相机可绑定特定帧做切镜；撤销为 `Ctrl+Z` / `Shift+Ctrl+Z`，`F9` 打开 Adjust Last Operation 调整刚执行操作的参数。 | `docs.blender.org` 两篇正文 HTTP 200 **[文档已核]**；`www.blender.org` 403 Cloudflare；未启动 Blender 实操 |
| 14 | Blender 样机资产生态（BlenderKit 搜索 API + 官方扩展 JB3D Labeler、Mockup Screenshoter） | 3D 模板场景与标签贴图扩展生态 | https://www.blenderkit.com/api/v1/search/?query=mockup&asset_type=model 、https://extensions.blender.org/search/?q=mockup 、https://extensions.blender.org/add-ons/jb3d-labeler/ 、https://extensions.blender.org/add-ons/mockup-screenshoter/ | BlenderKit `mockup` 模型资产检索返回 `count: 1922`（如 Cosmetic Mockup、Olay Serum Mockup、Perfume Bottle Mockup White Background 等成套「模型+材质+灯光+机位」场景）；JB3D Labeler 提供免手撸 UV 的 **Standard Label**（保持图片宽高比、标签列表支持重排/显隐/锁定/混合/居中）与 **360° Wrap**（自动判断包裹轴与接缝、可调接缝位置）双工作流。 | API 返回 JSON 200；`extensions.blender.org` 搜索页、JB3D Labeler 详情页 HTTP 200 **[页面/接口已核]**；Mockup Screenshoter 详情页标题 HTTP 200，其「Capture your screen to make mockups in Penpot」描述取自官方搜索列表卡片 **[列表信息已核]** |

### C. GitHub 开源类（10 个）

星数来自 `api.github.com/search/repositories` 实时查询（查询日 2026-12-29）。源码级结论只写给真正读取了源文件的项目。

| # | 项目（仓库链接） | 类型 / 技术栈 | 星数与最近 push | 一句话特点（仅限已核实内容） | 证据级别 |
| --- | --- | --- | --- | --- | --- |
| 15 | [CristianOlivera1/openvid](https://github.com/CristianOlivera1/openvid) | 浏览器录屏 + 3D 样机 Demo 制作器（Next.js + Three.js + FFmpeg.wasm + MediaBunny + html-to-image） | ★3,104 / push 2026-12-24（`main`） | 把录屏或图片套上 3D 样机与 3D 变换，加时间轴缩放运镜、100+ 预设背景（含 Unsplash/纯色/渐变）与文字/形状/SVG/图片叠加，纯浏览器内用 FFmpeg.wasm 导出 480p–4K 的 MP4(H.264)/WebM(VP9 透明)/GIF/PNG/WebP/JPG/AVIF；本地视频存 IndexedDB、用户设置存 LocalStorage。 | **[README 已核]**；根目录 `CLAUDE.md`、`LICENSE.md` 与 `app/`、`components/`、`hooks/`、`lib/` 结构经 GitHub 页面内嵌 JSON 核实（源码未逐行读；自部署 README 要求配置 `.env` 与 Supabase 凭证） |
| 16 | [daveearley/screenshot.rocks](https://github.com/daveearley/screenshot.rocks)（线上 https://screenshot.rocks/ ） | 截图浏览器/手机外框样机编辑器（React + dom-to-image，MIT） | ★813 / push 2026-09-24（`master`） | 单张底图 + 5 种框体（`Browser`/`Device`/`Twitter`/`None`/`Code`）切换：新底图按 `height > width` 自动选手机或浏览器框，并为每种框体单独记忆缩放比例与画布像素尺寸；支持 `paste` 粘贴、`?image=` URL 传图、自定义预设存 `localStorage`、同步点击手势内用 Promise `ClipboardItem` 复制 PNG（专门兼容 Safari 手势限制）。 | 线上首页 HTTP 200；逐行读取 `useImageInput.ts`、`useKeyboardShortcuts.ts`、`historyStore.ts`、`presetsStore.ts`、`appStore.ts`、`data/presets.ts`、`utils/image.ts` **[代码已核]** |
| 17 | [btahir/shotcandy](https://github.com/btahir/shotcandy)（线上 https://shotcandy.app/ ） | 开源截图美化与多样机设计工具（Next.js，MIT） | ★76 / push 2026-12-24（`main`） | 「⌘V 粘贴即出片，且所有风格缩略图用用户自己的图渲染而非样例图」；44 个一键风格分 8 族、按适配度排序并含 `From your shot` 图片取色族；`G` 打开风格库、`S` Candy Shuffle 重掷背景+倾斜+边框；批量最多 100 张图共享样式并有 **`All / This image`** 作用域开关；按发布目的地（X/LinkedIn/IG/Product Hunt/README/Slack 等）选尺寸并校验平台体积上限；支持复制到剪贴板。 | 线上首页 HTTP 200（可见 `Auto Export`、`Paste from clipboard`、`Try a sample`、`No upload` 按钮文案）；功能点均来自 README 明确段落 **[README 已核]**，未逐行读引擎源码 |
| 18 | [Just-Moh-it/Mockoops](https://github.com/Just-Moh-it/Mockoops) | 录屏动画样机模板生成器（Next.js + Remotion Lambda + S3 + MongoDB + Recoil，MIT） | ★604 / 最后 push 2024-03-13（`main`，维护停滞） | 用动画模板（Angled Presentation、Quick Teaser、Laptop Zoom、Text Reveal、Rotate Title）把录屏变成短片，参数改动即时预览；但真实 MP4 渲染强依赖 AWS Lambda 部署、Linode S3 桶与 MongoDB 缓存（不配云环境只能在浏览器预览）。 | **[README 已核]**；README 自述源于黑客松项目、代码较乱；作为「云渲染重依赖」的反面参照 |
| 19 | [dotnetdreamer/open-screenshot-generator](https://github.com/dotnetdreamer/open-screenshot-generator) | 应用商店截图/预览视频/图标全家桶（Tauri 桌面 + Next.js Web + CLI + MCP） | ★320 / push 2026-12-25（`main`） | 把商店素材做成三段式 CLI：`fill --screenshots ./shots`（选模板并摆放截图）→ `render`（出图）→ `verify`（按商店规则校验），外加 `doctor` 环境检查与 `install` 编码 agent 接入；本地设计与导出无需后端，云保存/社区流为可选后端。 | **[README 已核]**（命令块逐行核对自 README 第 111–149 行）；未运行其 CLI |
| 20 | [pixelsign/html5-device-mockups](https://github.com/pixelsign/html5-device-mockups) | HTML5/CSS/SVG 设备外框资源库（非编辑器，MIT） | ★3,676 / push 2026-11-20（`master`） | 136 款设备外框（109 SVG + 27 PNG）通过 `data-device`、`data-orientation`、`data-color` 声明式组合；支持横竖屏方向、多配色，SVG 用裁切对齐真实屏幕圆角/刘海/挖孔，缩放保持设备宽高比。 | **[README 已核]**（完整设备目录表核对）；它是前端展示外框库而非样机编辑器 |
| 21 | [anatolykopyl/vue-three-d-mockup](https://github.com/anatolykopyl/vue-three-d-mockup) | Vue 3D 手机样机组件（Three.js） | ★51 / push 2023-02-17（`master`） | 通过 `<Mockup screen="...">` 传入图片/`<video>` 元素或数组做多屏贴图，`position`/`rotation` 也支持按屏数组；README 明确警示：**用 `display: none` 隐藏的原生 `<video>` 不会显示在 3D 贴图上（要用 `visibility: hidden`）**，且 `screen` prop 对视频非响应式、视频需加载完成后再挂载组件。 | **[README 已核]**；视频贴图 DOM 可见性注意事项对 Vitrine 有参考意义 |
| 22 | [fabrik42/responsive_mockups](https://github.com/fabrik42/responsive_mockups) | 无头网页截图批量套样机脚本（PhantomJS 时代） | ★280 / 最后 push 2015-12-26（`master`） | 用无头浏览器按多种分辨率截取网页并自动套进样机模板——「无头批量多尺寸出样机」的早期形态。 | **[GitHub Search API 描述已核]**；未读源码，技术栈已过时，仅作模式对比 |
| 23 | [alxpez/vuegg](https://github.com/alxpez/vuegg)（**同名歧义排除**） | GUI 界面线框/原型编辑器（Vue，非视觉样机） | ★2,324 / 最后 push 2023-03-01 | 搜索 `mockup generator` 高星前列，但 README/描述为「dnd visual editor - mockups and code in one go」，做的是界面原型线框与代码生成，不是把设计贴进产品模型展示。 | **[API 描述已核]**；排除出迁移对象 |
| 24 | [jdittrich/quickMockup](https://github.com/jdittrich/quickMockup)（**同名歧义排除**） | HTML 界面线框原型工具（非视觉样机） | ★531 / 最后 push 2020-10-02 | 描述为「HTML based interface mockups」，同属 UI wireframe 而非 product mockup，说明 GitHub 搜 `mockup` 必须先过滤线框原型类项目。 | **[API 描述已核]**；排除出迁移对象 |

### 本机已有资料核查说明
- `research/` 下存在 `pinterest_catalog.json`、`raw_01..06*.json` 与 `refs/` 下 6 类参考图（`01-device-3d` 到 `06-gallery-y2k`）。这些是视觉风格参考图，不是交互拆解证据（`alt` 多为 Pinterest 通用占位文案）。
- 仓库内 `grep -ri superopc` 仅命中 `docs/CONTRACTS.md:10` 一行灵感描述（「全屏 3D 画布 + 极简悬浮胶囊 HUD + 两点动画 + 时间轴关键帧 + 环境光 + 焦距 + 导出」），**仓库内并不存在早前对 `mockup.superopc.app` 的独立拆解记录文档**。因此本报告直接对线上 SuperOPC 构建产物做了重新核验（见 #1）。

---

## 二、共性交互范式总结（6 条）

### 范式 1：样机选择器是「给当前主角换壳」，不是「往舞台加演员」；叠加必须显式触发

- **现象与证据**：
  - **SuperOPC [代码已核]**：设备选择器 `onSelectDevice` 的核心分支为 `e.id === r9 ? nL(!1) : sc(m7(a_, r8, r9, e.id, B.getTime(), { target: r4, simpleMode: !tQ, restoreEnvironment: !tQ, inheritPose: tQ && n7 }))`。`r8` 是当前设备实例 ID、`r9` 是旧型号、`e.id` 是新型号——点击不同型号把新模型交给状态事务替换**当前实例 `r8`**，点击已选中的型号只关闭面板（`nL(!1)`），完全不产生新实例。高级模式另给一个「下次切换沿用已记录姿态」开关（`inheritDeviceTransform`），提示文案写明「仅对尚无记录的样机生效，使用一次后关闭。已有样机优先恢复自己的设置」，代码里选中后立即 `re(!1)` 复位。
  - **Rotato [文档已核]**（`/help/replace-device`、`/help/multiple-devices`、`/help/dupliate-device`）：把动作分成两条互不相混的路——`Replace Device`（按钮在检查器，快捷键 `Shift–Command–R`）「reuse an existing scene with a different phone... Rotato keeps the screen artwork and swaps the hardware」，并提醒替换后检查屏幕尺寸/构图及动画首中尾，建议「Save a copy... Use Undo to compare with the original」；增加设备必须去场景级 `Devices` 列表点 **`Add`**（在 `Add Device` 选择器里挑）或用 **`Duplicate Device`**（检查器按钮 / `⌘D` / `Option+拖动移动箭头` / `Control–Command–方向键`）。多样机靠 `Devices` 区块里的**布局按钮（layout button）一键排列整组**，相机取景（`Camera`）与单体位置尺寸（`Position & Scale`）分开编辑；物体被遮挡或出画时专门有 `Devices` 列表用来选中（`/help/device-list`）。
  - **Shots.so [代码已核 + 页面已核]**：采用 **Slide（页）** 隔离构图——快捷键表有 `New slide: N`、上一页/下一页 `← →`、跨页 `⌘← →`；官网写 `Pre-made layouts. Angles, arrangements and devices, tailored to your content in one click`，导出时按 `active`（当前页）或 `all`（全部页）区分范围。
  - **screenshot.rocks [代码已核]**（`src/stores/appStore.ts:128-141`）：单张底图 `imageData` 全程保留，切换的是 `frameType`（`Browser` / `Device` / `Twitter` / `None` / `Code`）。
- **为什么这样设计**：用户打开样机库时的心理任务是「**比较并挑出最适合这件作品的那一个壳**」，决策过程是收敛的；如果每次点击都创建新物体，比较 5 个模型就会得到 5 个叠在一起的模型（正是用户实测截图里海报、手机、杂志叠在画布中央的根因），比较成本直接变成清理成本。多设备同框展示（生态叙事）是另一种明确意图，主流工具因此把它放到显式的 `Add` / `Duplicate` / 布局按钮 / 新 Slide 后面。
- **单样机快速出图 vs 多样机组合场景的关系**：行业不是二选一，而是用「**默认单一当前目标 + 显式容器承载组合**」同时满足——单样机走「选一个壳 → 贴一张图 → 导出/复制」最短路径；多样机通过显式 Add/Duplicate 或官方预设进入，并依靠图层面板（Rotato `Devices` list）与布局按钮维持秩序。

### 范式 2：素材填充遵循「落点/当前目标优先、空槽按序填充、溢出只进库不乱盖」；粘贴（Cmd+V）是标配入口

- **现象与证据**：
  - **落点与当前目标优先 [代码/文档已核]**：
    - SuperOPC 舞台拖放蒙层文案 `studio.stage.dropHint` 就是「**松开鼠标，将素材应用到当前样机**」（副提示「支持图片、视频与 GIF 动图」），`onDropMediaFile` 直接调 `handleSourceFile`（代码中的 `oh`），而 `oh` 最终调 `a8.upload(e, 当前face)` 上传到当前激活贴图面（如 `"front"`/`a8.face`，行李箱贴纸等少数模型走专用多贴面分支）。`window` 的 `paste` 监听在「弹窗未开、焦点不在输入框」时取 `clipboardData.files` 中第一个 `image/*`、`video/*` 或 `application/pdf` 文件，调同一个 `handleSourceFile(n)` 并 toast `已粘贴剪贴板素材`；没有文件时才回退到关键帧姿态粘贴（`pastePose()`）。
    - Rotato `/help/scene-background` 明确区分落点：「**Dragging media onto a device changes its screen. Drop onto the background or use the background's own file chooser when you want to change the scene behind it.**」（拖到设备上换屏幕，拖到背景上换背景）。多显示器设备在 `Screen` 面板先选 display，再 Import 或 **paste**（`/help/multiple-displays`）；`quick-start` 也写明检查器 `Screen` 里可「choose or paste media」。
  - **自动补默认样机 + 空槽顺序填充 + 溢出兜底 [Shots.so 代码已核]**：Shots.so 的素材导入函数在 `autoplace:{slideId}` 模式下：先检查该 slide 是否存在 `mockup` widget，没有就先执行 `widget.mockup.add({ history: "skip", persist: "none" })` 自动补一个默认样机（`history:"skip"` 避免为自动创建单独记一步撤销）；随后把导入的文件按顺序分配进 `componentItems.filter(a => !a.spec.media)`（**未占用媒体槽位**）的队列；若文件多于空槽位，剩余文件的 `target` 为 `null`——**只进素材库，不覆盖已有槽位、不新建物体**。
  - **批量多文件的分流提示 [Rotato 文档已核]**：`/help/batch-rendering` 明确提醒：多张截图拖到设备上会进入 **Batch snapshot 批量出静帧流程**（选一个输出文件夹 → 可选文件名做标签 → 一次渲染多张）；而在时间轴上用 `Add screen contents` 导入多文件则会生成**带时长的屏幕内容序列（做视频用的）**。同样是多文件输入，用明确意图（对话框或入口位置）区分「批量出 N 张静帧」与「做一个时间轴序列」，避免隐式歧义。
  - **粘贴即出图与示例图兜底 [页面已核]**：`mockup.new` 首页直接放 `Ctrl + V` 按钮、全屏拖放提示和 `Don't have an image? Try a sample`；`shotcandy.app` 首页实测可见 `Paste from clipboard` 与 `Try a sample`；`screenshot.rocks` [代码已核] 在 `utils/image.ts` 监听全局 `paste`（跳过 `INPUT`/`TEXTAREA`/`contentEditable`），并支持 `?image=<url>` 参数直接带图进入编辑器。
- **多槽位如何引导用户准备尺寸合适的图**：
  - SuperOPC 设备副标题直接写屏幕原生像素与尺寸（如 `1206 x 2622 · 6.3 英寸`、`3024 x 1986`、`2400 x 2400`），折叠机写明「上传图片或视频，自定义内外屏幕内容」。
  - Mockuuups 帮助文章（`/help/article/22-...`）说明打开具体 mockup 时**左上角直接显示屏幕尺寸与 mockup 尺寸**；并提供 `Crop` 按钮支持手动拖动或按预设区域裁剪（`/help/article/21-...`）。
  - Rotato 有专门的屏幕尺寸面板动作（`/help/screen-size`）：把当前朝向下的可见屏幕尺寸复制为**纯文本、SVG 或 Figma frame**，贴回设计工具当画布，并明确区分「屏幕内贴图像素尺寸」与「整张导出画布尺寸」。
- **为什么这样设计**：样机工具最高频的素材是「刚截的一张屏」，它往往还在剪贴板里。每多一次「存盘 → 找文件 → 导入 → 点槽位 → 选素材」都会劝退轻度用户；但全自动填充又必须保证**不悄悄覆盖用户已调好的另一个槽位**，所以 Shots.so 只填空槽、SuperOPC/Rotato 由「当前激活贴图面/选定 display」决定替换目标，是最稳妥的两条互补规则。

### 范式 3：构图与机位预设追求「一键回到专业机位、随时可还原」，画幅与模型尺寸变化不应让主体飞出画面

- **现象与证据**：
  - **快捷视角 [SuperOPC 代码已核]**：舞台右上角 `role="toolbar"` 的「快捷视角」下拉（`stage-view-presets-trigger`）提供 `正视图`（`front` → 角度数组 `[0,0,0]`）、`左斜视`（`iso-left` → `[-10,28,0]`）、`右斜视`（`iso-right` → `[-10,-28,0]`）、`俯视图`（`top` → `[-65,0,0]`）以及分隔线后的 `重置姿态 ⇧R`；菜单底部常驻一行操作提示「左键旋转 · 右键平移 · 滚轮景深 · Shift 锁轴」（说明它给视角同时，还把「怎么转回去」直接告诉用户）。
  - **焦段场景化 [SuperOPC 代码已核]**：24 / 35 / 50 / 85 / 135mm 五个焦段按钮下方配「焦段指南」解释（`studio.camera.use24`～`use135`：24 拍电子屏幕墙/户外广告牌把环境一起收入、35 拍夹持/悬挂展架交代结构、50 拍书籍/手提袋/手机以完整轮廓为起点、85 拍金属罐/瓶子/护肤品收紧取景突出标签、135 从当前机位取局部特写看表盘/商标/装订），另有 `恢复此样机的默认焦距（{mm} mm）`（`resetLens`）。
  - **相机与单体变换分离 + 悬浮控制器 [Rotato 文档已核]**：`/help/camera-control` 与 `/help/quick-start` 反复强调 `Camera`（整体视角，影响所有设备）与 `Position & Scale`（当前设备在场景里的位置）是两组不同编辑；舞台底部有浮动相机控件（手型拖拽平移、放大镜拖拽变距、彩色旋转控件按固定步进转角）；`/help/device-poses` 提供按设备而定的初始姿势（如竖屏、横屏、半折叠）；`/help/device-gizmo-snapping` 在拖动中心手柄靠近画布中心/三分线时出现黄色参考线，旋转靠近 45° 刻度时显示黄色角度确认吸附。
  - **相机视图与 1:1 像素检查 [Blender 文档已核]**：`Numpad0` 一键进出相机视角且二次按可回到之前透视视角；`Home`（Frame Camera Bounds）把相机框居中并适配视口；`Zoom Camera 1:1` 让预览框严格等于输出像素大小，方便检查小字是否清晰。
  - **预设整体构图 [Shots.so 页面已核 / screenshot.rocks 代码已核]**：Shots.so 用 `Pre-made layouts` 一键给出角度+排布+设备组合；screenshot.rocks `data/presets.ts` 的每个内置预设同时绑定画布宽高、缩放百分比、圆角、阴影、旋转角与背景渐变，注释写明「Purposeful compositions; each defines its position so a preset always produces the same layout」（保证预设结果是确定构图而非随机）。
- **为什么这样设计**：3D 相机自由度高，但「旋转了 40° 就找不到正面」是样机用户的日常挫败；确定性机位预设是「后悔药」，也是构图质量的下限保证。同理，把「屏幕里内容的比例/像素」与「整张图的画布尺寸」拆开，才能避免用户换画幅后误以为贴图被拉伸。

### 范式 4：背景与光影用「素材取色 + 精选预设」打底，高级滑块退居其次；环境/模型参数一键联动

- **现象与证据**：
  - **从素材提取颜色生成背景 [代码/页面已核]**：
    - Shots.so 官网主打「Magic backgrounds. Drop in your shot and Shots picks colors that match it.」前端代码中进一步核实到：从图片/视频（`extractColorPalettesFromVideo`，首帧回调 + 250ms 延迟等策略）提取 `colorPalettes` 并缓存，分析色温（`warm`/`cool`/`neutral`）、能量（`vibrant`/`muted`/`balanced`）、明度（`dark`/`light`/`medium`）、对比度与色相家族；背景风格常量数组包含 10 种自动取色变体：`gradient-solid`、`gradient-bright`、`gradient-area`、`gradient-hue`、`mesh-hue`、`mesh-bright`、`mesh-area`、`mesh-solid-multi`、`mesh-bright-multi`、`mesh-area-multi`（`dominantColor`/`brightness`/`hue`/`area` 四种取色依据）。
    - Rotato `/features` 原文：「The background is often 50% of the video or image... **Rotato extracts your brand colors.** You can choose any custom color. Or an image. Or a video. Or a 3D gradient.」`/help/scene-background` 补充背景类型有纯色、渐变、图片、视频、天空、环境、透明；图片背景支持 `Fit` / `Fill` / `Stretch` 并调模糊、饱和度、缩放以免抢主体。
    - Shotcandy [README 已核]：`From your shot` 背景族从截图本身构建调色板，风格缩略图全部用用户当前图渲染，并把适合当前截图的风格排在前面。
  - **一键组合与随机灵感 [README 已核]**：Shotcandy 的 `S`（Candy Shuffle）一次重掷背景、倾斜角度与边框三者的组合，让用户不靠逐个滑块也能快速试出协调方案；Rotato 提供 Clay（去反光纯看造型）、Generic（无品牌特征手机/笔电）、Universal（纯屏幕自适应任何素材比例）三种非特定外观模式。
  - **背景细节调节 [代码已核]**：SuperOPC 背景支持线性/径向/角度/菱形四种渐变，以及翻转渐变、旋转渐变、色标位置、中心 X/Y 等精细控制。
- **为什么这样设计**：非美术出身的设计师手动配渐变最容易「脏、灰、抢主体」，而素材自身的颜色天然是最安全的搭配色——用算法先给一个「同色系但低冲突」的底色或渐变，再让用户微调，比丢给用户 6 个空色标高效得多。Clay/Universal 模式则解决了「我不想让具体手机品牌抢戏」与「我也不知道这个图该配什么屏」的两个边缘刚需。

### 范式 5：导出把「复制到剪贴板」与「按用途选尺寸」放在主路径；批量导出先定范围、目录与命名

- **现象与证据**：
  - **复制到剪贴板是正式按钮 [代码已核]**：
    - Shots.so 导出面板有独立的 `Copy to clipboard` 按钮（与 `Download` 并列，仅当前范围可用时展示），复制成功 toast 为标题 `Copied to clipboard`、副标题 **`Paste it anywhere ⌘V`**，复制中显示 `Copying your Shot…`，失败有专门错误 toast `The image couldn't copy`。
    - `screenshot.rocks` 的 `src/utils/image.ts` 实现 `copyImageToClipboard`：注释明确写「Call synchronously from the click: Safari only allows clipboard writes that start inside the user gesture」，在点击同步执行流里调用 `navigator.clipboard.write([new ClipboardItem({ 'image/png': render() })])`（传入尚未 resolve 的 Blob Promise），旧浏览器再降级为 `render().then(...)`；统一用 PNG 格式写剪贴板。导出 WebP 时还检测 `canvas.toDataURL('image/webp')` 是否真的返回 WebP，防浏览器静默降级成 PNG。
    - Rotato `/help/snapshot` 更进一步：除了 `Image` 保存 PNG/WebP/AVIF，还允许「**直接把这个渲染好的预览从导出区拖进另一个 App**」；`/help/clipboard-mockups` 支持系统级复制截图后在预览浮窗里挑 4 个即时样机之一，直接拖去 Finder 或别的 App。
  - **按发布目的地/固定像素预设收口尺寸 [README/文档已核]**：Shotcandy 让用户先选「这张图发去哪」（X、LinkedIn、Instagram、Product Hunt、README、Slack、docs 或 Open Graph 1200×630），自动定尺寸、格式、质量并检查文件大小是否超平台限制（UI 给绿色对勾），支持 1×–4× 与文件名模式。Rotato `/help/render-resolution` 提供**可搜索的画布格式选择器**（输入关键词回车选中，Esc 保留原格式），选固定像素预设（如具体某款 iPhone 的 App Store 截图尺寸）时**直接采用预设精确像素并隐藏多余的 `Size` 控件**，选弹性格式时才露出尺寸输入；并建议大导出前先渲一小段检查小字。
  - **批量导出的取舍光谱（并非都鼓励全量批导）**：
    - Shots.so [代码已核]：导出按钮文案随范围切换（当前单页/全部页 `all` 对应不同文案）。
    - Shotcandy [README 已核]：批量样式调整用 **`All / This image`** 开关明确控制是改全部还是只改当前一张；批量结果可打包 ZIP、直接写入电脑文件夹（Chrome/Edge）或调手机分享面板，且保留原始文件名。App Store 套装支持 3–10 张同尺寸统一改风格后整套导出 ZIP。
    - Rotato [文档已核]：`/help/batch-rendering` 批量出图前**先在对话框里选一个目标文件夹**，可选 `Use file name as label` 把文件名变成 3D 标签文字；`/features` 宣传 `Snapshot All iPhone Sizes in one click` 和一次拖入多张图在所有 App Store 尺寸渲染。
    - 反向证据——Mockuuups [文档已核，注意文章日期 2021-12-28]：帮助文章《Can I export all mockups (bulk export)?》明确回答 **「No, bulk export of all mockups is not possible. You can only export mockups one by one either from mockup's detail or from the main library grid.」**，但支持在网格卡上直接快捷导出或在详情页选预设尺寸/自定义宽度导出（`/help/article/26`、`/help/article/27`）。
  - **CLI 批量范式 [README/文档已核]**：`open-screenshot-generator` 把自动化拆成 `fill`（模板填图）→ `render`（渲染）→ `verify`（按商店规则验收）三步；Vitrine 自身已有 `cli/vitrine-render.mjs` 多画幅批量出图（`--sizes`、`--format`、`--transparent`），而 Rotato CLI 强调 `rotato skill show` 给 AI agent 提供自描述说明。

### 范式 6：交互细节讲究「预览无副作用、空态有抓手、快捷键分场景、撤销有明确边界」

- **现象与证据**：
  - **悬停只预热不篡位 [SuperOPC 代码已核]**：设备选择器网格里非当前项的 `onPointerEnter`（仅限 `pointerType === 'mouse'`）和 `onFocus` 调的是 `u(c)`——一个 **200ms 防抖的模型缓存预热函数**（通过 `MessageChannel` 给 Service Worker 发 `type: "warm-model"` 消息预热模型资源；`navigator.connection.saveData` 为真、`effectiveType` 含 2G 或 `document.hidden` 时直接跳过；离开/失焦 `onPointerLeave`/`onBlur` 取消计时器 `d()`）。也就是说鼠标扫过一排模型时**画布不会闪变**，只在后台把模型文件备好，点击才真正提交切换并关闭弹窗。选择器可访问性细节：`aria-pressed` 标当前项、缩略图用真实模型预览图（`src=a.preview` 的 `<img>`）、方向键 `ArrowUp/Down/Left/Right` 按网格坐标（`offsetTop`/`offsetLeft`）寻行寻列、`Home`/`End` 跳首尾，分类切换平滑滚动 280ms 但在 `prefers-reduced-motion: reduce` 下直接瞬时定位，数量徽标用 `tabular-nums`。
  - **空态与草稿恢复 [页面/代码已核]**：`mockup.new`、`shotcandy`、`screenshot.rocks` 都有 `Try a sample` / `openDemo` 示例图入口；SuperOPC 有本地草稿自动保存与恢复提示（`草稿已存本机`、`已恢复上次未保存的修改`），且预设加载期间若用户改了场景，提示「加载预设期间你编辑了场景，已保留当前修改」（`studio.preset.keptEdits`），避免异步加载预设把用户刚改的内容静默覆盖。
  - **快捷键：单键快捷 + 输入框保护 + 按模式过滤 [代码已核]**：
    - SuperOPC 快捷键表（从源码数组逐字提取）：
      - `U` 上传或替换素材、`D` 打开设备选择、`C` 打开画布比例、`T` 添加文字轨道（非付费层在数组后 `.filter` 隐藏）、`K` 切换自动关键帧、`Shift+R` 重置设备变换；
      - `⌘/Ctrl+E` 打开导出、`⌘/Ctrl+S` 存为预设、`⌘/Ctrl+,` 打开设置、`?` 帮助与快捷键、`Esc` 关闭菜单或弹窗、`Space` 播放暂停、`⌘/Ctrl+C / V` 复制/粘贴关键帧姿态或剪贴板素材（另有逐帧前进后退、跳关键帧、入点/出点、分割/复制/删除片段等高级快捷键）。
      - 帮助弹窗顶部明确写提示：「光标在输入框中时，单键快捷键会自动禁用」（代码判断 `hb(C)` 等焦点守卫，`isComposing` 也跳过）。
    - Shots.so 快捷键表（按分组渲染，并用 `animated` 布尔标志过滤静态/动态模式专属项，静态模式下隐藏播放与片段剪辑类快捷键）：General（`⌘\` 侧栏、`N` 新 slide、`⌘P` 预览、`⌘Z`/`⇧⌘Z` 撤销重做）、Panels（`S` Slide、`M` Mockup、`T` Text、`A` Audio 面板直达）、Playback（`Space` 播放/暂停、**按住 `Space` 2× 速度预览**、`←→` 步进 0.1s）、Slides、Timeline clips（`⌘C/X/V/D` 复制/剪切/粘贴/复制片段、按住 `⌥` 悬停加片段）。撤销/重做按钮的悬停气泡直接渲染 `⌘` `Z` 键帽角标。
    - `screenshot.rocks` [代码已核]：`Escape` 按层级逐级退出（正在画标注 → 取消绘制；有选中标注 → 取消选中；有激活工具 → 取消工具；在标注模式 → 退出标注模式），避免一按 Esc 把所有面板全关掉。
  - **撤销粒度：显式检查点 vs 全局定时器合并**：
    - SuperOPC 代码片段中在特定动作前显式调用 `checkpoint()`（如 `ov=()=>{a2.checkpoint(); ...}`）记录撤销检查点。
    - `screenshot.rocks` [代码已核]（`historyStore.ts`）暴露显式 `saveState()`，配合 `pauseRecording()` / `resumeRecording()`（`applySnapshot` 期间 `isRecording=false`，防止撤销回放本身再生成历史记录），上限 `MAX_HISTORY_SIZE = 50`，并支持 `⌘Z` / `⇧⌘Z` / `⌘Y`。注意它换底图（`setImageData`）会调 `resetImage()` 清空历史（`historyStore.clear()`）——适合「换一张截图重开一张图」，但**不适合**「换样机壳对比效果」（Rotato 明确教用户用 Undo 对比换壳前后）。

---

## 三、可迁移清单（面向 Vitrine Wave 2 与后续迭代）

> **优先级说明**：
> - **P0**：直接解决「点样机叠加」核心诉求，或修复素材导入/粘贴/导出链路中的确定性断链与错误反馈。
> - **P1**：显著提升「单样机快速出图」效率与专业感的短平快能力，多数能在各席独占文件内闭环。
> - **P2**：体验增强或跨主控底层文件的重改造，不建议挤占 Wave 2 核心收口时间。
>
> **改动量说明**：`S` ≈ 半天内、单文件小改；`M` ≈ 1–2 天、2–3 个文件联动含自测；`L` ≈ 需改 3D 渲染管线/主进程或新数据模型，跨多模块。
>
> **下表所有「Vitrine 现状」均来自本次逐文件阅读本地源码（已核对行号）**。

| 功能点 | 参考来源 | Vitrine 现状（含具体文件路径） | 优先级 P0/P1/P2 | 改动量 S/M/L | 归属席位建议 R2/R3/R4/R5/R6 |
| --- | --- | --- | --- | --- | --- |
| **P0-1 点击样机卡 = 原位切换当前样机型号，而非叠加新物体**（保留对象 ID、姿态与可迁移贴图；「添加到场景」降级为卡片悬停次级小按钮或 `Alt/Shift+点击`；当前型号卡片高亮 `aria-pressed` 并去掉误导性 `+` 角标与「添加到场景」toast） | SuperOPC `onSelectDevice`（原位替换 `r8` 实例型号、点同项只关面板）[代码已核]；Rotato `Replace Device` 保留画面换硬件、用 Undo 对比 [文档已核]；Shots.so 面板切壳心智 [代码已核] | `src/ui/panels/sidebar/MockupsTab.tsx:88-91` `handleAdd` 直接 `addObject(id)` 并 toast「已添加…到场景」；`:155` title 写「点击添加…拖拽到画布」；`:220` 卡片常驻酸柠 `<Plus>` 角标；`:256` 底部「点击或拖拽到画布添加」；完全未读 `selectedObjectId` 做当前型号高亮。`src/store/sceneStore.ts:314-321` `addObject` 只 `push` 新对象。现有 `src/ui/panels/storeActions.ts:70-97` `switchObjectModel` 走 `st.addObject` + `st.removeObject(objectId)`：**生成新 ID 导致 `timeline.tracks`（`src/anim/tracks.ts:248` 按 `o.id` 匹配）和 `timeline.simple.startPoses/endPoses` 失联**；贴图仅按 `obj.media[s.id]` 同名字符串保留（`:79`），但 37 款槽位 ID 极不统一（`screen`/`poster`/`front`/`artwork`/`label`/`wrap`/`printArea`/`cover`/`mainScreen`/`face`/`outerScreen` 等），手机切海报必丢图 | **P0** | **M** | **R2**（主责：`sceneStore.ts`、`MockupsTab.tsx`、`LayersTab.tsx`；`ObjectTab.tsx` 调用切换与 `storeActions.ts` 清理见下方协调清单） |
| **P0-2 切换型号后自动取景对焦（Auto-frame）**（按新模型 `def.focusDistance` 对齐相机距离、target 对准视觉中心而非地面，保留当前观察方向；切换被 3D 相机阻尼平滑过渡承接，并与切换动作共享同一步撤销） | SuperOPC `restoreEnvironment`/`focusDistance` 按机型恢复默认焦距 [代码已核]；Rotato 替换型号后提示检查 framing 与尺寸 [文档已核]；Blender `Home` Frame Camera Bounds [文档已核] | `src/types/scene.ts:151` 已为 37 款模型定义 `focusDistance`（注释「相机推荐取景距离（cm）」）：如 WatchUltra 20、面霜罐 20、PhonePro 38、BillboardStreet 420。但全仓只有 `src/ui/panels/inspector/TransformSection.tsx:76` 读它，`addObject`/`makeObject`/`switchObjectModel` 都不用它——从手机切到广告牌仍停在 `DEFAULT_CAMERA`（约 62cm 距离），直接怼在墙面上。相机平滑过渡已内置：`src/three/stage/CameraRig.tsx:112` 监听 `store.camera.position/target` 外部变化自动 `syncGoalRef` 阻尼插值，无需改 `CameraRig.tsx` | **P0** | **S–M（按 M 排期）** | **R2**（在 `sceneStore.ts` 切换 action 内同步更新 `camera.position/target/focusDistance`；对象在场景中的摆位策略可配 `reframe?: boolean` 默认 true） |
| **P0-3 修复窗口拖入文件「假导入」，改为入库并自动贴到当前样机目标槽位 + 蒙层指明落点** | SuperOPC `dropHint`「松开鼠标，将素材应用到当前样机」[代码已核]；Shots.so `autoplace` 空槽顺序填充、溢出只进库 [代码已核]；Rotato 拖到设备换屏幕、拖到背景换背景 [文档已核] | **确定性断链 bug**：`src/ui/panels/DropOverlay.tsx:15-21` 的 `useFileDrop` 回调里只弹 `toast('已导入 N 个素材，点击素材可应用到选中样机')`，**从未调用 `addAssets`**；而 `src/three/media/useFileDrop.ts:140` 只调 `onAssetsRef.current(assets)`，自身不写 store（`src/three/` 内无任何 `addAssets` 调用）。结果用户拖文件进窗口看到「已导入」成功提示，素材库却为空。且蒙层只写「松开即可导入」，不告诉用户会贴到哪。另外 README 宣称「拖拽模型卡到画布添加」，但全仓仅 `MockupsTab.tsx:15,164` 设置 `MODEL_DRAG_MIME`，**没有任何画布落点监听它**（`useFileDrop.ts:28` 还显式忽略非 `Files` 拖拽），拖卡到画布无响应 | **P0** | **M（仅拖放文件自动贴图本身为 S–M；模型卡拖画布落点需主控配合）** | **R6**（`DropOverlay.tsx` 单文件即可闭环文件入库+自动贴槽+落点文案；模型卡拖画布落点交主控 `src/App.tsx`，本席不越界） |
| **P0-4 全局 `⌘/Ctrl+V` 粘贴剪贴板图片/视频直达当前目标槽位**（跳过输入框、弹窗与导出中；文件名友好化为 `剪贴板截图-HHmmss`；目标槽位 = 用户最近聚焦的槽位卡 > 选中样机主槽位） | SuperOPC `window` `paste` 监听（文件优先贴当前 face，无文件才贴姿态）与 toast「已粘贴剪贴板素材」[代码已核]；Shots.so `paste` → `autoplace` [代码已核]；Rotato `Screen` 面板粘贴与 `multiple-displays` [文档已核]；Shotcandy / mockup.new / screenshot.rocks 均已核实支持粘贴 | 全仓 `src/` 无 `paste` 事件监听（`grep` 0 命中）。`electron/main.ts:654` 虽有 `{ label: '粘贴', role: 'paste' }` 原生菜单项，但渲染层无人接收它触发的 DOM paste。`src/ui/panels/hooks.ts` 已导出可复用的 `isEditableTarget`（`:21`）与 `ingestFile` 已在 `@/three/media` 导出（`src/three/media/index.ts:8`） | **P0** | **M** | **R6**（常驻 `paste` 监听挂在 R6 独占且常驻挂载的 `src/ui/panels/TextOverlayLayer.tsx` 最稳妥，不受侧栏切页/HUD 隐藏影响；或交主控收口进 `hooks.ts`）。槽位聚焦状态需 R2/R5 配合（见协调清单） |
| **P0-5 静帧导出「复制到剪贴板」一键直达**（导出弹窗内静态图模式提供主/次并列按钮，固定用 PNG 写入剪贴板以保留透明与兼容性；复用 `exportStill` 自带素材门禁；成功 toast 提示可直接 `⌘V` 粘贴） | Shots.so `Copy to clipboard` + `Paste it anywhere ⌘V` toast [代码已核]；screenshot.rocks `copyImageToClipboard` 同步点击内传 Promise 给 `ClipboardItem` [代码已核]；Shotcandy 导出含 copy to clipboard [README 已核] | `src/ui/panels/ExportDialog.tsx` 只有 `开始导出` 与 `社媒全套尺寸` 两个按钮（`:285-297`）；`src/export/download.ts:69-92` 只会弹系统保存框或 `<a download>` 下载，全仓无任何 `clipboard.write` / `writeImage` | **P0** | **S–M（按 S–M 约 50 行内）** | **R6**（`ExportDialog.tsx` 内闭环；Electron 渲染层 `file://` 安全上下文可直接用 `navigator.clipboard.write` + `ClipboardItem({'image/png': promise})`，失败 toast 提示改用保存文件；若后续要上原生 `clipboard.writeImage` IPC 再走主控） |
| **P0-6 离散切换动作撤销独立成步，且导出参数不污染场景撤销栈** | SuperOPC 显式 `checkpoint()` [代码已核]；screenshot.rocks 显式 `saveState()` + 回放期 `pauseRecording` [代码已核]；Rotato「Use Undo to compare with the original」[文档已核] | `src/store/history.ts:11` `COALESCE_MS = 320`，所有 `TRACKED_KEYS` 变更一律走同一个 320ms 防抖合并：快速连点两个样机（或拖滑块后立刻切样机）会被合并成一步，`⌘Z` 一次跨过多步。`:26` 还把 `exportSettings` 放进 `TRACKED_KEYS`——在导出弹窗改长边/格式后按 `⌘Z` 会优先回退导出参数而非场景操作。另外 `src/store/history.ts` 不在任何 Wave 2 席位独占列表内 | **P0** | **S**（主控改 `history.ts` 约 10 行导出 `commitHistoryNow()`，R2 在离散动作前调用） | **R2**（主责调用方；`src/store/history.ts` 修改需主控执行，见协调清单） |
| **P1-7 多槽位智能填充规则与「导入即应用」分流**（优先级：显式目标槽位 > 最近聚焦槽位 > 兼容空槽（按 `spec.aspect` 与素材宽高比距离排序）> 首选兼容槽位保底；多文件按序填空槽、溢出只入库并如实 toast 数量） | Shots.so `autoplace` 只填空槽、溢出 `target:null` [代码已核]；SuperOPC 贴当前激活面 [代码已核]；Mockuuups 导入自动应用到整个画廊 [文档已核，2021] | `src/ui/panels/storeActions.ts:18-36` `applyAssetToObject` 只看 `slotAccepts`（图片/视频类型），`empty` 按声明顺序取第一个，**不比 `spec.aspect`**；`AssetsTab.tsx:60-72` `handleImport` 只 `addAssets(imported)` 入库不贴图，用户还要手动再点一次缩略图；`MediaSlotCard.tsx:53-72` 卡片内导入则只取 `imported.find(...)` 第一个匹配文件贴当前卡（多选了 5 张只贴第 1 张，其余入库无提示） | **P1** | **M** | **R5**（`AssetsTab.tsx` 改「导入并应用」主按钮 + 次级「仅入库」，多文件按 `pickTargetSlot` 顺序分配；`applyAssetToObject` 所在 `storeActions.ts` 需主控收口或改为调用 R2/R5 共享纯函数） |
| **P1-8 素材库「最新在前」与最近使用/当前已用标识** | Mockuuups 搜索浮层内置 `Recent` / `Clear` / `Trending` 分组 [页面已核]；Shots.so 素材库 `Media added to your library` 反馈 [代码已核] | `src/store/sceneStore.ts:470-473` `addAssets` 用 `s.assets.push(a)` 追加到末尾；`src/ui/panels/sidebar/AssetsTab.tsx:138` `{assets.map(...)}` 正序渲染——**刚导入的新素材排在素材库最底部**，素材一多用户导入后第一眼根本看不到新图，得滚到底部找 | **P1** | **S**（UI 渲染改为 `[...assets].reverse()` 或按添加时间倒序，不改 store 顺序即可） | **R5**（`AssetsTab.tsx`） |
| **P1-9 槽位卡比例与推荐像素尺寸可读性 + 点击聚焦目标槽位**（把 `1:2.17` 这类小数比改为最简整数比或 `9:19.5` / 推荐像素，并在聚焦卡上给出「当前粘贴目标」细框标识） | Rotato `screen-size`（区分屏幕尺寸与画布尺寸、复制文本/SVG/Figma frame）[文档已核]；Mockuuups 左上角显示屏幕尺寸 [文档已核]；SuperOPC 副标题写 `1206 x 2622` [代码已核] | `src/ui/panels/inspector/MediaSlotCard.tsx:49` `ratioText = spec.aspect >= 1 ? '${aspect.toFixed(2)}:1' : '1:${(1/aspect).toFixed(2)}'`——`PhonePro` 的 `aspect = 9/19.5 ≈ 0.4615` 显示为 `1:2.17`，用户很难换算该做多大的图；槽位卡也没有「当前激活/粘贴目标」状态，只有 `filled` 态样式 | **P1** | **S–M** | **R5**（`MediaSlotCard.tsx`；`activeSlotId` 字段由 R2 加进 store） |
| **P1-10 静态快捷机位预设组（正视 / 左斜 3/4 / 右斜 3/4 / 俯视 / 恢复默认机位）** | SuperOPC `viewPresets` 下拉（front/iso-left/iso-right/top + reset）与角度三元组 [代码已核]；Rotato 浮动步进旋转控件与 `device-poses` [文档已核] | `src/ui/panels/inspector/SceneTab.tsx:198` 「相机镜头」区只有焦距滑块、`FOCAL_STOPS` 数字 pill、DOF 与自动旋转滑块，**没有任何静态机位角度预设**（`src/anim/motionPresets.ts` 的 10 个运镜预设是给时间轴写关键帧的，在 `TimelineDock.tsx` 应用，不是静态视角切换）；`TransformSection.tsx` 的 `handleFocus` 只聚焦不改变方位角 | **P1** | **S–M** | **R5**（`SceneTab.tsx` 直接 `patchCamera({ position, target })` 即可复用 `CameraRig.tsx:112` 现成阻尼平滑过渡，无需改 stage 文件；可选快捷键 `1/2/3/4` 需主控 `hooks.ts`） |
| **P1-11 修复「聚焦到对象」瞄准模型底部地面原点** | Blender `Frame Camera Bounds` 居中取景框 [文档已核]；SuperOPC 视觉中心机位 [代码已核] | `src/ui/panels/inspector/TransformSection.tsx:75-96` `handleFocus` 直接 `target: [tx, ty, tz]`（即 `object.transform.position`）。但模型几何以底部为原点：`src/three/devices/PhonePro.tsx:181` `<group position={[0, H / 2, 0]}>`（底座在 y=0），`SerumPumpBottle.tsx:236` 主体在 y=10.5。点「聚焦到对象」把相机 target 拉到 y=0 地面，模型上半截跑到画面上方 | **P1** | **S**（用目标组 `Box3` 中心或 `position.y + 参考半高` 作为 target，并叠加 `def.focusDistance` 距离） | **R5**（`TransformSection.tsx` 单文件可改；若要精确包围盒中心可用 `@/three/stage` 暴露信息或近似高度系数，避免越界改 stage） |
| **P1-12 「从素材取色配色」一键背景 + 画廊安全随机换色**（提供「从当前样机素材取色」按钮与 2–3 组「同色系深浅 / 邻近色 / 陶土中性底」一键配色循环，不脱离深夜画廊色感） | Shots.so `Magic backgrounds` 10 种取色模式与色温/明度分析 [代码已核]；Rotato `extracts your brand colors` [页面已核]；Shotcandy `From your shot` 与 `S` 一键换组合 [README 已核] | `src/ui/panels/inspector/SceneBackdropSection.tsx` 已支持纯色/线性或径向渐变（2–6 色标、角度）/图片/透明、模糊、不透明度，`ScenePostSection.tsx:73-87` 也已有暗角与颗粒滑块——**基础很全，唯独没有「根据素材一键配色」**，用户只能手点色标（`COLOR_PRESETS` 只有 8 个固定色，`constants.ts:236`） | **P1** | **M** | **R5**（`SceneBackdropSection.tsx` 内写纯前端 Canvas 降采样取色函数：32×32 采样、滤掉近黑/近白/极低饱和像素、按色相桶取权重前两名转 HSL 调亮/压暗成背景色标，调现有 `patchBackdrop`，**不新增文件、不改 `types/scene.ts`**） |
| **P1-13 构图辅助线叠加层（三分法九宫格 / 中心十字 / 9:16 短视频安全区，可开关且不进入导出）** | SuperOPC `studio.stage.guides`：`guideGrid`（三分法九宫格）、`guideCenter`（中心十字线）、`guideSafeZone`（短视频安全区社媒避让）[代码已核] | 全仓无构图辅助线。但 `.af-shell__stage` 已锁定画幅框（`src/App.tsx:120`），且导出静帧 `src/export/still.ts` 是抓 WebGL 画布 + `drawTextLayers` 离屏合成文字，**不截图 DOM 覆盖层**——把 `pointer-events:none` 的辅助线 DOM 放进 `TextOverlayLayer.tsx` 天然不会混入导出（再加 `exporting` 时强制隐藏双保险） | **P1** | **S–M** | **R6**（`TextOverlayLayer.tsx` 渲染辅助线）；开关状态与开关按钮位置需 R2 在 `setUI` Pick 加 `'showGuides'`（非 `TRACKED_KEYS` 的瞬时 UI 态）、R5 在 `SceneTab.tsx` 或 R4 在 `TopBar.tsx` 放开关 |
| **P1-14 焦段场景化中文指南与「按当前样机恢复推荐焦距」** | SuperOPC `studio.camera.use24`–`use135` 按拍什么讲焦段 + `resetLens` 恢复机型默认焦距 [代码已核] | `src/ui/panels/inspector/SceneTab.tsx:209-222` `FOCAL_STOPS`（`[24,35,50,85,135]`，`src/ui/panels/constants.ts:231`）只渲染光秃数字 pill，新手不知道 24 和 135 该拍什么；Vitrine `ModelDefinition` 有 `focusDistance` 但无 `defaultFocalLength` 字段，可用按类别推荐焦距映射（数码屏幕 50、包装 85、海报/广告牌 35）做恢复按钮 | **P1** | **S** | **R5**（`SceneTab.tsx` 单文件加一段按当前焦距/选中模型类别切换的提示文案 + 一个恢复推荐焦段小按钮） |
| **P1-15 用户预设跨重启持久化 + 真实 3D 渲染缩略图**（替换现在的纯背景色块缩略） | `screenshot.rocks` `presetsStore.ts` `localStorage` 持久化自定义预设与 `presets.ts` 结构化构图预设 [代码已核]；SuperOPC `草稿已存本机` 与 `我的预设` 持久体验 [代码已核] | `src/store/sceneStore.ts:506-519` `saveCurrentAsPreset` 只 `s.userPresets.unshift(preset)` 写内存；`toDocument()`（`:618-631`）不含 `userPresets`，全仓 `localStorage` 使用为 0——**刷新/重启后「我的预设」全部丢失**。`src/ui/panels/sidebar/PresetsTab.tsx:147-158` `currentThumb()` 只返回背景色/渐变 CSS 字符串，缩略图卡上看不到 3D 样机造型 | **P1** | **M** | **R5**（`PresetsTab.tsx` 内做 `localStorage` 读写与挂载时水合 `useSceneStore.setState({ userPresets })`，带 try/catch 容量保护；缩略图用 `@/three/stage` 已导出的 `getActiveCanvas()`（`src/three/stage/index.ts:20`）drawImage 缩到 320px 宽转 `webp` dataURL，`preserveDrawingBuffer:true` 已开所以能取到帧，无需改主控文件） |
| **P1-16 社媒批量导出：修复「取消保存也谎报全部成功」+ 画幅子集勾选 + 导出后「打开所在文件夹」** | Rotato 批量先选目标文件夹一次落盘 [文档已核]；Shotcandy 按用途选尺寸与平台限制检查、保留文件名 [README 已核]；Shots.so `active/all` 范围明确 [代码已核] | `src/ui/panels/ExportDialog.tsx:162-170` `runSocialPack` 循环里 `await downloadResult(o.result)` **没接收返回值就 `okCount += 1`**（`:165-166`）。而 `downloadResult` 在 Electron 下用户点「取消」会返回 `null`（`src/export/download.ts:76`）——**用户 5 个保存框全点取消，最后仍弹 toast「社媒全套 5 张已全部导出」**。另外 `ExportDialog.tsx:151-170` 连弹 5 次系统保存框、不能勾选只要哪几个比例；而 `window.vitrine.revealInFolder` 早已在桥里实现（`src/types/scene.ts:422`）却完全没用上 | **P1** | **S–M（勾选+诚实计数+reveal 为 M 偏小；一次选目录批量静默写盘需主控补选目录 IPC）** | **R6**（`ExportDialog.tsx`：本地 state 勾选画幅子集、Electron 下 `downloadResult` 返回 null 视为取消不计成功、toast 如实报「已保存 X/Y 张」、成功后提供「在 Finder 中显示」调现成 `revealInFolder`。想彻底一次选目录免 5 连弹需主控加 `openDirectory` IPC 配合现成的 `window.vitrine.saveFileSilent`） |
| **P1-17 样机库卡片信息升级：型号级视觉区分与规格副标题（去掉「5 个分类共用 1 个线稿」）** | SuperOPC 每张卡用真实模型预览图 `a.preview`、副标题写像素规格、数量用 `tabular-nums` [代码已核]；Mockuuups 与 Rotato 目录卡片均为具体机型外观图 [页面已核] | `src/ui/panels/sidebar/MockupsTab.tsx:23-66` 的 `CategoryGlyph` 只按 5 个大类画 5 张 SVG 线稿——9 款数码设备共用一个手机图标、9 款包装共用一个瓶子图标（`:188`），用户不读中文名根本分不清折叠屏和手表、精华瓶和易拉罐 | **P1** | **M** | **R2**（`MockupsTab.tsx` 先把副标题从 2 行 `blurb` 精简为「槽位数 + 主槽位宽高比/比例标签」、并为每个型号或细分子类（手机/折叠/手表/笔记本/海报/书/瓶/罐/盒/服饰/展台）绘制对应特征线稿 `switch(modelId)`；真实 3D 渲染缩略图留到 P2-20） |
| **P1-18 顶栏画幅选择器视觉化与画幅切换构图提示（不破坏 `.af-shell__stage` 锁比例逻辑）** | Shots.so 官网 `Custom frame sizes` 与社媒/App Store 尺寸直接可选 [页面已核]；SuperOPC `画布尺寸：{size}` 与 Auto/填充切换 [代码已核] | `src/ui/panels/TopBar.tsx:191-197` 画幅只是一个宽 132px 的 `SelectField` 下拉；画幅锁定由 `src/App.tsx:72-75,120` 的 `--stage-ratio` 与 `.af-shell__stage` 实现（冻结关键路径不可破坏）。切画幅后用户看不到「导出长边将对应多少像素」，也不知道换竖屏后主体是否居中 | **P1** | **S–M** | **R4**（`TopBar.tsx` 在画幅选择处显示比例小图标或当前像素提示，样式放 `src/styles/panels.css`；**严禁改动 `.af-shell__stage` 的比例计算与尺寸规则**，如加外框描边/角标也只能是非侵入视觉层） |
| **P1-19 基础控件快捷键提示与数字等宽细节（IconButton/Tooltip 支持快捷键键帽，计数/读数用 `tabular-nums`）** | Shots.so Undo/Redo 按钮悬停气泡内嵌 `⌘` `Z` 键帽 [代码已核]；SuperOPC 快捷视角菜单尾部标 `⇧R`、数量用 `tabular-nums`、选择器完整方向键导航与 `aria-pressed` [代码已核] | `src/ui/kit/IconButton.tsx` 等只靠原生 `title` 文字提示快捷键（`TopBar.tsx` 多处手写 `title="隐藏界面 (H)"` 格式不一）；`src/ui/kit/Segmented.tsx` 作为左侧主导航（`LeftSidebar.tsx`、`RightInspector.tsx`）目前未确认是否支持方向键切换与 `role="tablist"`（交由 R3 检查） | **P1** | **S–M** | **R3**（`src/ui/kit/*.tsx` 内为 `IconButton` 增加可选 `shortcut?: string` 用统一 `<kbd>` 样式展示、校准 `Segmented` 键盘可达与 `tabular-nums`；不新增 CSS 文件，样式写进 `src/styles/kit.css`） |
| **P1-20 左/右栏面板快捷切换与「样机」页快捷键直达（如 `M` 打开样机库，`D`/`M` 不与文字输入冲突）** | Shots.so `S`/`M`/`T`/`A` 一键切面板 [代码已核]；SuperOPC `D` 打开设备选择、`C` 画布比例且输入框聚焦时禁用单键快捷键 [代码已核] | `src/ui/panels/hooks.ts:36` `handleGlobalKeydown` 目前全局单键只有 `Space`、`H`、`?`，没有打开样机库或聚焦搜索的快捷键；`LeftSidebar.tsx`（R4）已有 `SidebarTab`（`'mockups'` / `'presets'` / `'layers'` / `'assets'`）状态切换 | **P1** | **S** | **R4**（`LeftSidebar.tsx` 增加搜索框聚焦快捷键响应/侧栏过渡；`hooks.ts` 属于主控未分配文件，全局 `M` 键注册交主控加 4 行并用 `isEditableTarget` 守卫，新快捷键文案同步交 R6 更新 `HelpModal.tsx`） |
| **P2-21 显式「多样机快速排版」布局按钮（仅对场景里 ≥2 个样机对象生效：并排 / 前后错落 / 扇形展开，一键重排位置）** | Rotato `/help/multiple-devices` 场景级 `Devices` 区「Use a layout button... to arrange the whole group quickly」[文档已核]；Shotcandy 6 种多屏布局（Side by side/Overlap/Hero/Cascade/Fan/Grid）[README 已核] | Vitrine 允许多对象，但增加对象只能靠点样机卡叠加或 `LayersTab`/`ObjectTab` 的复制按钮（`duplicateObject` 固定 `position.x + 6` 偏移，`sceneStore.ts:338`），没有「把现有多个对象一键排成好看组合」的功能——导致用户既怕叠加，又缺乏组合后的整理工具 | **P2** | **M** | **R2**（完全在 R2 独占文件内闭环：`sceneStore.ts` 加 `arrangeObjects(layout: 'row' \| 'cascade' \| 'fan')`，`LayersTab.tsx` 在「样机对象」标题右侧 `right` 或空态/多选说明处加排版按钮组，只对 `objects.length >= 2` 启用） |
| **P2-22 样机真实 3D 缩略图缓存（替代 SVG 示意线稿）** | SuperOPC 真实模型预览图 [代码已核]；Mockuuups/Rotato 真机渲染缩略图 [页面已核] | 同 P1-17，`MockupsTab.tsx` 目前是 `CategoryGlyph` 线稿。直接每次进页面实时渲染 37 个 3D 模型做缩略图会卡首屏且抢 WebGL 上下文 | **P2** | **L** | **R2**（消费侧 `MockupsTab.tsx`；生成侧需主控离屏渲染或预生成 PNG/WebP 静态资源到 `build/`/`public/`，不在 Wave 2 各席独占文件内，不建议 Wave 2 硬做） |
| **P2-23 同构图多素材批量套图出静帧（N 张海报图套进同一手机构图，一次出 N 张）** | Rotato `/help/batch-rendering` 多图拖到设备批量出同构图静帧（与做时间轴序列区分）[文档已核]；open-screenshot-generator `fill --screenshots` → `render` [README 已核] | `src/export/batch.ts` 已经导出通用 `exportBatch(items)`，每个 `BatchExportItem` 自带 `apply: () => void`（注释甚至写了「如 setAspect / 切机位 / 改文案」），但 UI 只用了 `exportSocialSizes` 切画幅，没有「切槽位素材」的批量任务；且落盘仍走 `downloadResult` 连弹保存框 | **P2** | **M** | **R6**（`ExportDialog.tsx` 内用现有 `exportBatch` 构造「轮换主槽位 `assetId`」的 `apply` 列表即可复用渲染与进度；顺滑落盘依赖主控先补 `openDirectory` + 已有 `saveFileSilent` 能力） |
| **P2-24 3D 视口内物体移动/旋转手柄（Gizmo）与吸附提示** | Rotato `device-gizmo-snapping`（中心手柄对齐中心/三分点黄线提示，旋转环 45° 刻度黄字确认）与 `dupliate-device` Option 拖箭头复制 [文档已核] | 全仓 `grep TransformControls` 为 **0**——`src/three/stage/SceneObjects.tsx` 只挂了点选 `onClick` 和 `OrbitControls` 相机控制，用户在 3D 画布上**无法直接拖动样机位置/旋转样机本体**，只能去 `src/ui/panels/inspector/TransformSection.tsx` 手输 X/Y/Z 数字 | **P2** | **L** | **R5**（`TransformSection.tsx` 可加「显示移动手柄」开关入口；核心实现 `TransformControls` 与关键帧回写在 `src/three/stage/SceneObjects.tsx`，属主控/stage 范围，须主控统筹，不建议塞给 R5 越界改） |

### ⚠️ Wave 2 文件边界与主控协调清单（各席动手前必读，避免违反互斥契约）

对照 `.crew-vitrine-ux2.md` 的独占文件表，以下文件**不在 R2–R6 任何一席的独占列表内**，请对应席位不要直接改，由主控统一兜底（或主控明确书面授权后再动）：

1. **`src/ui/panels/storeActions.ts`**（未分配席位）：
   - 含 `switchObjectModel`（`:70`）与 `applyAssetToObject`（`:18`）。R5 的 `ObjectTab.tsx`（`:11,126`）和 `AssetsTab.tsx`（`applyAssetToObject`）正在 import 它。
   - **建议**：R2 把新的「原位切换」action 直接写进 `src/store/sceneStore.ts`（`SceneStoreState` 接口也在该文件内，**不需要改主控的 `src/types/scene.ts`**）。R5 把 `ObjectTab.tsx:126` 改为调用 store 新 action。`storeActions.ts` 里旧 `switchObjectModel` 由主控删除或改成委托给 store 新 action 的薄封装，避免两套切换逻辑并存；`applyAssetToObject` 同理，把「目标槽位挑选纯函数」放到 R5 `MediaSlotCard.tsx` 或 R2 `sceneStore.ts` 导出后由主控同步 `storeActions.ts`。
2. **`src/store/history.ts`**（主控维护文件，R2 不独占）：
   - 建议主控导出 `commitHistoryNow()`（内部直接调现有的私有 `commitPending()`），并把 `'exportSettings'` 从 `TRACKED_KEYS` 移除（或单独合并）。R2 在 `switchModel` / `addObject`（显式添加）/ `applyPreset` 等离散动作前调用 `commitHistoryNow()`（若 store 不便反向 import `history.ts` 形成循环，可沿用 `sceneStore.ts:40` 已有的 `MediaCacheCleanup` 注入模式：`history.ts` 启动时通过 `registerHistoryCheckpoint(fn)` 把回调注入 `sceneStore.ts`，零循环依赖，改动仅约 12 行）。
3. **`src/ui/panels/hooks.ts`、`src/App.tsx`**（主控文件）：
   - `hooks.ts` 的 `handleGlobalKeydown` 是全局单键快捷键最干净的家（`M` 开样机库、`1–4` 快捷视角等）。若不放 `hooks.ts`，`⌘/Ctrl+V` 粘贴监听放 R6 常驻挂载的 `TextOverlayLayer.tsx` 完全可行（`App.tsx:122` 在 `!isCli` 时始终渲染它，与 `hudHidden` 无关）。
   - 模型卡拖拽到画布添加：若保留「拖拽到画布」文案（`MockupsTab.tsx:256`），主控需在 `App.tsx` 的 `.af-shell__stage` 容器或 `SceneObjects` 层监听 `MODEL_DRAG_MIME` 的 `dragover/drop`；**若 Wave 2 不做画布落点，建议 R2 直接把卡片文案与底部提示里的「拖拽到画布添加」删掉**，消除 README 与代码不符的虚假宣传。
4. **共享新字段的最小契约建议（请 R2 统一加到 `src/store/sceneStore.ts`，全部属 UI 瞬时态、不进 `TRACKED_KEYS`、不进 `.vitrine.json`）**：
   - `activeSlotId: string | null`（当前聚焦的媒体槽位 ID，供 R5 `MediaSlotCard` 点击时写入、R6 粘贴时读取；当 `selectedObjectId` 变化时自动清空或校验属于该对象）；
   - `showGuides: boolean`（构图辅助线开关，加进 `setUI` 的 `Pick<...>` 联合类型一行即可，R6 读它渲染辅助线，R5/R4 调 `setUI({ showGuides: !s.showGuides })` 开关）。
5. **快捷键帮助同步（R6 独占 `src/ui/panels/HelpModal.tsx`）**：
   - `HelpModal.tsx:13` 目前写 `Delete` 的描述是「删除选中的样机、文字或时间轴关键帧」，但 `src/ui/panels/hooks.ts:94-104` 实际只删选中的文字或样机（没处理关键帧）——R6 顺手修正这条文案（或让 `hooks.ts` 支持删关键帧后保持一致）。
   - Wave 2 任何席位新增 `⌘V` 粘贴、`U` 上传、`M` 样机库、`Shift+R` 重置姿态等快捷键，都请在回执里列出，由 **R6** 统一补进 `HelpModal.tsx` 的 `SHORTCUTS` 数组。
6. **关于 R5 独占 `src/ui/panels/inspector/*.tsx` 的数量**：契约写「6 个」，目录实际有 **7 个** `.tsx`（`MediaSlotCard`、`ObjectTab`、`SceneBackdropSection`、`ScenePostSection`、`SceneTab`、`TextTab`、`TransformSection`）。本报告给 R5 的建议全部落在现有这 7 个文件与 `sidebar/AssetsTab.tsx`、`sidebar/PresetsTab.tsx` 内，**不新建 inspector 子文件**。

---

## 四、明确不建议照搬的做法及原因（避免盲目堆砌功能）

1. **不把 Blender 的 Operator / UV 工作流搬进 Vitrine（包括选面贴标签、UV 编辑、`F9` Adjust Last Operation 浮窗、小键盘数字快捷键体系）**。
   - 原因：Blender 强大但陡峭，`JB3D Labeler` 存在的意义恰恰就是「让 Blender 用户不用手撸 UV」（其官方描述原话）。Vitrine 37 款模型已经预埋好媒体槽位和 `cover/contain/stretch`，用户不该感知面、接缝或材质节点。`F9` 事后调参面板可以用现有的「非模态检查器实时参数 + `⌘Z` 撤销」自然覆盖，另造一套浮层只会和现有检查器打架。
2. **不照搬 Mockoops 的云渲染三件套（AWS Lambda + S3 + MongoDB）与一切依赖外部账号/后端才能出片的架构**。
   - 原因：`Mockoops` 不配 Lambda/S3/MongoDB 就无法导出 MP4（其 README 自述仅浏览器预览可用）；`openvid` 自部署也要求配 `.env` 和 Supabase 凭证。这与 Vitrine「全部本地生成、素材不出电脑」的核心承诺直接冲突。Vitrine 已有的本地 WebCodecs 视频编码 + 无头 Electron CLI 比云渲染更契合桌面场景（Rotato 也把 `Offline-first`、`hosts no designs in the cloud` 当成头等卖点）。
3. **不把「角度变体」当成独立模型卡复制到样机库（不学 Mockuuups 把一台 iPhone 拆成 31 个角度模板卡）**。
   - 原因：Mockuuups 的 31 个角度本质上是 31 张固定角度的预渲染/固定机位模板（`iPhone 18 Pro Perspective Right`、`Isometric Left` 等），这是静态/半静态模板库的商业模式（卖 5,300+ 模板数量）。Vitrine 的模型是实时参数化 3D，相机旋转本来就能看任意角度——学它把 37 款膨胀成上千个角度卡只会毁掉搜索和选择效率。正确解法是 **P1-10 快捷机位预设** + **P1-17 真实外观缩略图**，让用户在 37 款里秒选、一键换角度。
4. **不照搬 `screenshot.rocks`「换素材/换底稿即清空撤销栈」，也不退回 DOM 外框截图范式**。
   - 原因：`screenshot.rocks` `setImageData` 里调 `resetImage()` → `historyStore.clear()`，换图后无法撤销。样机「换壳对比」必须保留 `⌘Z`（Rotato 官方教程明确教用户用 Undo 对比替换前后）。同理，`pixelsign/html5-device-mockups` 这类 CSS/SVG 2D 设备外框库和 `screenshot.rocks` 的 `dom-to-image` 截图导出，完全支撑不了 Vitrine 的 PBR 材质、环境反射、DOF 与 3D 相机运动，绝不为了「轻」把 3D 贴图降级成 DOM `<img>` 叠层。
5. **既不保留隐式叠加，也不走向另一个极端「彻底锁死只能单物体」**。
   - 原因：用户否决的是「点击样机卡意外叠加」，不是否决多物体组合本身。Vitrine 的差异化卖点恰恰是 README 强调的「场景装置（`set-clay-arch` 拱门、`set-stone-podium` 水磨石展台等 0 槽位陈设）用来搭配手机、海报、瓶罐构建完整橱窗构图」，以及 6 套官方多物体场景预设。若像 `screenshot.rocks` 那样彻底只存单个 `imageData`，橱窗叙事就没了。第三条路最稳：**默认原位切换当前选中样机 + 显式次级「添加到场景」+ 图层页一键排版（P2-21）+ 官方预设**。`set-*` 装置卡的点击规则建议 R2 明确写死并配测试：若当前选中对象本身是 `set-*`（或无选中主体），点击 `set-*` 原位替换当前装置；若当前选中的是带贴图的主产品而用户点 `set-*`，为避免误换主产品或原地叠加，**推荐默认替换场景里已有的 `set-*`（没有才追加一个并选中它，toast 明确写「已替换/添加展台陈设」）**；若主控希望规则最极简一致，则统一按「切换当前选中对象」处理——二选一都可，但必须确定、写进 `tests/switch-mockup.test.mjs`（R8）且 UI 有对应提示。
6. **不把 Rotato 的专业重资产能力（3D 爆炸图层、USB iPhone 实时投屏、路径追踪渲染预览、ProRes 4444/HEVC alpha 编码、Apple Intelligence 自然语言命令建议）列为本期迁移项**。
   - 原因：这些功能在 Rotato 官方页面真实存在且很强，但每一个都要引入新的底层依赖（Figma 插件协议与图层映射、macOS USB 投屏框架、路径追踪渲染器、平台编码器、特定 macOS 版本与系统语言限制的本地大模型）。对当前「先把切样机和素材交互理顺」的 1.1.0 目标来说投入产出比极低（全是 L 级跨底层工程），强行塞进 Wave 2 必然烂尾或引入不稳定。
7. **不用 Shots.so 的「Slide 分页数据模型」或 SuperOPC 的「设备片段 device clip 时间轴」替换 Vitrine 现有对象树与时间轴**。
   - 原因：Shots.so 的 `container.slides[slideId].widgets` 和 SuperOPC 的 `deviceInstanceId` + 时间轴 device clip（带 `Keep at least one device clip`、分割/涟漪删除片段等规则）都是围绕各自编辑器长期演化出的数据模型。Vitrine 已有稳定的 `scene.objects`、图层列表、对象/相机关键帧轨道、`.vitrine.json`（`version: 1`）与无头 CLI 契约，冻结契约要求不破坏这些关键路径。我们迁移的是「单一当前编辑目标」的心智，而不是推翻底层 schema。
8. **不引入登录墙、云模板库同步依赖或按分辨率/3D 格式锁付费的商业化门禁，也不加「全库批量导出 5300 张」式粗暴功能**。
   - 原因：Artboard Studio 新编辑器直接跳转 Sign in，Previewed 把 1080p+/3D/视频绑进付费档且依赖云存储模板——Vitrine 是本地开源桌面工具，加账号墙与付费分辨率限制毫无合理性（Shots.so、mockup.new、Shotcandy 都以「免登录先出图」为体验基石）。同时，像 Shotcandy 把「最多 100 张批量套版 + 代码高亮图 + 社交帖子名言卡」全塞进一个工具，属于截图美化全能工具的定位扩张；Vitrine 应守住「3D 陈列橱窗与动态海报」的核心，不把代码截图、推文卡片生成器等周边功能塞进来。
9. **不为了对齐参数表而新增渐变数学类型（菱形/角度渐变）或复杂 Mesh 渐变编辑器**。
   - 原因：SuperOPC 有 `angular`/`diamond` 渐变，Shots.so 有 `mesh-hue` 等网格渐变，但 Vitrine 的 `BackdropState.gradientType` 是 `'linear' | 'radial'` 联合类型，定义在主控的 `src/types/scene.ts` 并进入工程序列化与测试契约。为它改类型与渲染器属于跨边界改动，视觉收益远不如 P1-12 的「一键从素材取色」直接。
10. **不照搬部分开源工具忽略媒体解码与浏览器编码差异的「裸导出」做法**。
    - 原因：Vitrine 已有严格素材门禁（`src/export/still.ts` `ensureExportMediaReady` 等待素材进入终态并弹具体失败原因）和格式能力探测（`getSupportedVideoFormats`）。`screenshot.rocks` 用 `dom-to-image` 虽也检查了 WebP 回退，但其 SVG 导出只是外包一层 `<image>` 嵌 PNG 的伪矢量；这类取巧在 Vitrine 不应引入（保持 PNG/JPEG/WebP 真实位图编码诚实标注即可）。同样，对 `vue-three-d-mockup` README 提到的「`display:none` 视频不上贴图」教训，应继续依靠 Vitrine 现有的纹理缓存与门禁机制，不要为了省资源把在用 `<video>` 设成 `display:none`。

---

## 五、调研边界说明（哪些网站打不开、哪些只靠公开资料未实测）

为保证诚实可核验，以下逐条列出本次未拿到、只拿到部分证据或存在时效限制的项目。

### 5.1 完全打不开、被拦截、重定向后无人验证或目标未找到的对象

| 对象 / URL | 本次实测结果（精确状态） | 对结论的影响 |
| --- | --- | --- |
| **Screely** `https://screely.com/` | curl 跟随重定向后 HTTP 200，但最终页面 `<title>` 为 **`Domain Default page`**，加载脚本为 `https://assets.plesk.com/static/default-website-content/public/default-website-index.js`（Plesk 主机默认页），长度约 5.5KB，无任何 Screely 内容。尝试调 `https://archive.org/wayback/available?url=screely.com&timestamp=2024` 查历史快照，Internet Archive 返回 HTML 错误页 `Temporarily Offline` | **Screely 编辑器与所有功能均未核实**。清单 #6 如实记录死站状态，未把「Screely 有渐变背景/阴影/窗口框」等历史印象写成已核实功能，可迁移表中也未引用 Screely |
| **Smartmockups / Canva Mockups** | ① `https://smartmockups.com/` 最终落在 `https://www.canva.com/mockups/`，HTTP 200，但 `<title>` 为 **`Client Challenge`**（3KB 的反爬人机验证页，无正文）。② `https://help.smartmockups.com/` 重定向到 `https://public.canva.site/smartmockups-sunsetted`，该最终地址实测返回 **HTTP 404 `Not found`**。③ 尝试 `smartmockups.intercom.help` 与 `support.smartmockups.com` 均 **HTTP 000**（连接超时/失败） | 只能确认「Smartmockups 独立站已跳转 Canva，原帮助站指向 sunsetted 且已 404」。**未核实任何 Smartmockups 编辑器内功能，也未核实 Canva mockups 编辑器功能**；可迁移表不引用 Smartmockups |
| **「Mockup (by Rotato)」** | 候选域 `https://mockup.rotato.app/` 返回 **HTTP 000（连接失败）**。`itunes.apple.com` 官方 Search API（`entity=software&country=us`）查询 `term=Rotato` 与 `term=Morten+Just` 返回的结果中无 Rotato 开发者的独立 `Mockup` 应用（多为同名拼写旋转消除游戏）。官网 `rotato.app` 导航与帮助中心只有 Rotato（Mac / Web）、Rotato for Figma、Rotato Converter、Rotato CLI/MCP | **按「未核实到独立同名产品」处理**，未编造其功能，也未把其他家的 `Mockup` 软件张冠李戴到 Rotato 名下 |
| **Blender 主站** `https://www.blender.org/` | curl 请求返回 **HTTP 403**（Cloudflare `Just a moment...` 挑战页） | 改用可访问的 `docs.blender.org` 官方手册（HTTP 200）、`extensions.blender.org` 官方扩展站（HTTP 200）与 BlenderKit 公开 API（HTTP 200）完成 Blender 侧核验 |
| **Bing / DuckDuckGo 网页搜索与 Alma `WebSearch`** | ① Alma `WebSearch` 工具连续 3 次返回空数组 `results: []`（含不同 query 参数组合）。② `html.duckduckgo.com/html/` POST 请求 4 次均返回约 15KB 的非正常结果页（未解析出 `result__a` 节点，疑似反爬验证页）。③ `WebFetch` 请求 `https://www.bing.com/search?q=...` 虽 HTTP 200，但正文以大量内联脚本与 `PoWConfig`（工作量证明挑战配置）为主，未获得可靠的自然结果摘要 | 本报告**未使用任何搜索引擎摘要作为证据**。所有外部证据均直接来自目标站点公开页面/官方文档、`api.github.com`、`raw.githubusercontent.com`、GitHub HTML 内嵌 JSON 与 `itunes.apple.com` API |

### 5.2 页面可访问，但「未登录 / 未实际点击编辑器实测」的对象

> 本次为严格遵守「只能写 `docs/COMPETITIVE-RESEARCH.md` 一个文件、不得产生其他文件」的铁律，**没有启动浏览器截图落盘，也没有下载安装任何桌面 DMG/App**。以下对象的交互细节来自公开文档正文、官网文案或线上 JS 静态构建产物分析，未做运行时人工点击实测：

1. **SuperOPC**（`https://mockup.superopc.app/`）
   - 根路径是 Next.js 静态导出壳（HTML 约 4.8KB，只有 logo 与字体 CSS，`nextExport: true`）；`WebFetch` 的隐藏浏览器抓取返回的也主要是预渲染 HTML 与 CSS，未呈现完整工作台文本。
   - 本报告改用在 Node 内存中递归抓取 `/_next/static/chunks/*.js`（共 32 个 chunk 成功返回），直接分析其中英文 i18n 字典与 `25g_k1gqzud8o.js`（约 1.24MB）里的事件处理源码片段。
   - **已确认代码逻辑的部分**：设备选择器点击切换分支、悬停 `warm-model` 预热、快捷视角角度数组、`window` paste 分支、`U/D/C/T/K/Shift+R` 等快捷键数组、画布比例常量、焦段指南文案。
   - **未实测的部分**：实际导入图片/视频后的画面效果、导出 PNG/WebM/MP4/GIF 的真实像素与编码质量、付费墙（`lV.e` 会员标志、`PRO` 字样如长边 >1080 标 PRO）触发时的完整交互流程、`target: r4` 在复杂多贴面切换事务 `m7` 中的全部边界分支（`r4` 的定义位置未定位到，故报告中未对 `r4` 含义做武断断言，只引用了已核实的 `a8.upload(e, 当前face)` 上传逻辑）。
2. **Shots.so**
   - 首页（HTTP 200）与 FAQ、45 个前端 JS chunk（约 5.19MB）已读，核实了 `autoplace` 填充算法、快捷键表、`Copy to clipboard` UI、取色调色板与 10 种背景类型常量。
   - **未实测的部分**：点击首页「Start Creating」（是个 `<button>` 非 `<a>`）后进入的实际编辑器交互；`Upgrade to export` / `Upgrade to export all` 代码分支表明批量/全部导出与部分格式可能受会员限制，免费与付费的确切边界以官网 FAQ 文案（免费设计导出图片无水印免登录，视频导出/高画质/完整创意工具需付费）为准，未开会员或未登录实测。官网写「iPhone 18 Pro」等当前机型，说明页面为现行版本。
3. **Mockuuups Studio（含 `mockup.new`）**
   - 所有列出的公开页面 HTTP 200。**桌面 App（macOS/Windows/Linux 安装包）、Figma/Sketch/Express/Penpot 插件、Mockup Generator API 均未安装或调用实测**；在线编辑器（带登录墙 `Sign in or create an account` 浮层）未登录实测。
   - **文档时效风险（重要）**：本次读取的 7 篇导入/导出帮助文章（article 17、21、22、26、27、28 等）底部均标注 **`Last updated on December 2021`**（或 2021-12-28）。
     - 「导入自动应用到整个画廊」「`Cmd/Ctrl+O` 导入」「左上角显示屏幕尺寸」「导出可选预设尺寸或自定义宽度」「不支持批量导出全部 mockup」均来自这些 2021 年帮助文章；其中「5,300+ 场景库」「自动插入并缩放到画廊」在当前（2026）首页、`/mockup-generator/` 和 `/create/...` 页中得到印证，但**「不支持批量导出全部」这一结论在 2026 现行编辑器里是否仍然成立未实测**——本报告引用它仅用于说明其产品哲学取舍（精选单张而非暴力全量导），不建议把它当成 2026 铁律。
     - 文章 17 提到的按钮文案 `'Browser'` / `'Import Screens'` 位置（右下角）也未在现行 UI 实测。
4. **Previewed** 与 **Artboard Studio**
   - Previewed：首页与 `/mockups/3d/images/` HTTP 200，所有功能描述（2D/3D 快照/3D 动画、尺寸颜色透明度、拖拽定位、导出 JPEG/PNG/MP4、720p 免费与付费档位）均来自官网营销文案与 FAQ，**未登录编辑器实测**（定价数字如 `$9.99` 一次、Pro `$19/month billed $228` 为官网当时展示值）。
   - Artboard Studio：新版 `https://artboard.studio/editor` 实测 302 跳转至 `https://artboard.studio/editor/sign-in?redirect_url=...`（`<title>Sign in | Artboard Neo</title>`）；旧版 `https://app.artboard.studio/` 返回 HTTP 200 但只是 SPA 空壳（`<title>Design and animate | Artboard Studio</title>`）。**未登录实测任何编辑器内部功能**；5,000+ 模板、视频贴图与导出格式、价格（Lite $9/月、Pro $19/月按年、$129 买断，均摘自官网 FAQ 原文）均来自公开落地页。官网链接指向的 Figma 插件页（`figma.com/community/plugin/750673765607708804`）本次未打开 Figma 页面核验插件内细节。
5. **Pacdora**
   - 官网首页（HTTP 200）与 `/tools/mockup-generator`（HTTP 200）可读；`/3d-modeling/?model_id=...` 等具体建模编辑器未进入实操。
   - 「导出 4K JPG/PNG、MP4 或分享链接」「调角度、背景、颜色、图层」来自工具页正文；首页同时宣传 AI Packaging Design、AI background generator、dieline 尺寸材质纸张厚度定制，但刀模下载的具体文件格式（如 PDF/AI/DXF）本次读取的页面未明确列出，因此本报告**未断言具体刀模文件格式**。
6. **Rotato（Mac / Web / CLI / MCP）**
   - Mac DMG **未下载安装**，Web 版 `https://app.rotato.app/` 只核实到 HTTP 200 的落地页（`<title>Rotato 3D Mockups | Web</title>`，含「Rotato for browsers - also on Windows」「As easy as Powerpoint」文案），未点击「Get started」进入编辑器实操。
   - 25 篇官方帮助教程正文与 `/features` 正文均成功读取，可信度高；但注意：
     - 帮助教程部分快捷键（如 `Shift–Command–R` Replace Device、`⌘D` Duplicate、`Cmd-K` 命令面板、菜单栏剪贴板预览）语境偏向 **Mac 桌面版**，Web 版（Windows/浏览器）快捷键映射是否完全一致未实测。
     - `/help/command-palette` 中的自然语言提问「Suggestions」明确写明依赖 **Apple Intelligence** 开启且支持的机型与语言，不应当作跨平台通用能力。
     - `/help/agent-control`（AI/MCP）仅核实了官方 `/help` 索引里的标题「Create videos and stills with AI and MCP」、摘要与链接存在，未读取正文细节，故本报告未写其 MCP 具体工具参数。
     - 自测时猜过 `https://rotato.app/help/screen-sequences` 这个 slug，返回的并非文章正文（只有通用首页标题），因此**本报告未把该 URL 列为有效核验链接**，也未引用其正文。

### 5.3 GitHub 开源项目核验深度与 API 限流说明

- **API 限流经过**：`api.github.com` 未认证 Search API（限 10 次/分钟/IP）在前 5 次查询成功返回真实数据；随后因本机共享出口 IP（`45.78.216.154` / `45.78.216.152`）触发限流，返回 `API rate limit exceeded`，导致 `topic:device-mockup`、`mockup+three.js` 两次补充搜索及部分 `/readme` Core API 请求未成功。**没有用伪造数据补齐**——改用不限 API 配额的 `raw.githubusercontent.com` 与 `github.com/<owner>/<repo>/tree/...` HTML 内嵌 JSON 完成文件目录与源码读取。
- **各开源项目证据深度差异**：
  - **逐行读了源码**：`daveearley/screenshot.rocks`（7 个 TS 文件，见上表 #16）。因此其 `localStorage` 持久化、`setImageData` 自动按横竖比切框体、`historyStore.clear()`、Safari 剪贴板 Promise 技巧均为代码级事实。
  - **只读了 README + 线上首页可达性**：`btahir/shotcandy`（`shotcandy.app` HTTP 200 且首页按钮与 README 描述一致，但 44 种风格、`G`/`S` 快捷键、100 张上限、`All/This image` 等具体运行行为**未在浏览器点击实测**）。同理 `CristianOlivera1/openvid`（含「100+ 背景」「4K 导出」均为 README 自述指标，未本地构建验证）、`dotnetdreamer/open-screenshot-generator`（CLI 命令从 README 核对，未执行）、`Just-Moh-it/Mockoops`、`pixelsign/html5-device-mockups`、`anatolykopyl/vue-three-d-mockup`。
  - **仅 API 元数据描述**：`fabrik42/responsive_mockups`（2015 年项目，仅引用其「无头截图套模板」概念）、`alxpez/vuegg` 与 `jdittrich/quickMockup`（仅用于说明搜索关键词歧义，未作功能迁移来源）。
  - 所有开源仓库**均未 `git clone`、未本地安装依赖、未运行测试**；文中涉及它们的「工程取舍建议」是基于公开架构描述给出的分析判断，不代表已验证其代码无 bug。

### 5.4 本地 Vitrine 现状核查边界

- 报告中所有 Vitrine 代码现状、行号与「未实现/断链」结论，均来自对当前工作区源码的直接阅读与 `grep` 交叉验证（如 `DropOverlay.tsx` 未调 `addAssets`、`MODEL_DRAG_MIME` 无 drop 监听、`history.ts` 320ms 合并与 `exportSettings` 追踪、`exportSocialSizes` 循环 `downloadResult` 未判断取消返回值）。
- 这些本地 bug 与交互结论**均为静态代码审查结论**：本席严格遵守禁令，**没有运行 `npm run build`、`npm test`、Electron 或浏览器实测复现**。Wave 2 各席修复后应由主控统一跑构建/测试与实机点击验证。
