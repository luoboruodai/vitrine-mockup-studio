<div align="center">

<img src="build/icon.png" alt="Vitrine · 范样橱窗" width="128" />

# Vitrine · 范样橱窗

**跨平台 3D 样机陈列工具 —— 深夜画廊 × 独立杂志 × 陶土工作室**

[![License MIT](https://img.shields.io/badge/License-MIT-d8ff4a?style=flat-square&labelColor=0c0c0e)](LICENSE)
![Platform macOS·Windows](https://img.shields.io/badge/Platform-macOS%20%C2%B7%20Windows-f2efe9?style=flat-square&labelColor=0c0c0e)
![Electron 45](https://img.shields.io/badge/Electron-45-f2efe9?style=flat-square&labelColor=0c0c0e)
![Three.js](https://img.shields.io/badge/Three.js-0.187-f2efe9?style=flat-square&labelColor=0c0c0e)
[![Release v1.0.0](https://img.shields.io/badge/Release-v1.0.0-d8ff4a?style=flat-square&labelColor=0c0c0e)](https://github.com/luoboruodai/vitrine-mockup-studio/releases)

[English](README.en.md) | 简体中文

</div>

Vitrine（画廊与精品店的玻璃陈列柜）把海报、UI 界面、包装与服装印花放进有体积感的 3D 陈列场景里：调光、摆机位、排文字、打关键帧，再按社媒比例导出静帧或短视频，或用无头 CLI 批量出图。全部模型与灯光环境均为本地程序化生成，素材与工程文件不离开你的电脑。

---

## 核心特性

- **47 款纯程序化 3D 样机**：数码设备 10 / 平面印刷 15 / 包装器物 13 / 服饰配件 4 / 场景装置 5，厘米级建模，零外部 GLB / HDR 二进制下载依赖，搭配 18 种 PBR 材质预设（钛金属、拉丝铝、磨砂玻璃、素烧陶土、亚麻纸、丹宁、洞石等）。
- **深夜画廊级摄影棚**：8 套程序化 Lightformer 环境（柔光棚、暗调轮廓、美术馆天窗、日落暖阳、赛博霓虹、工业 Loft、陶土白棚、沙漠暮色），支持环境强度与旋转、纯色 / 渐变 / 图片 / 透明背景、4 种地面模式（无 / 阴影 / 反射 / 陶土）、等效全画幅焦距与景深（DOF、光圈、对焦距离）以及 Bloom / 色差 / 曝光 / 对比度 / 饱和度后期。
- **精细贴图系统**：图片与视频素材直接拖入窗口导入，绑定到模型的独立媒体槽位；支持 `cover` / `contain` / `stretch` 适配、UV 偏移、缩放、旋转、圆角与不透明度调节，空槽位使用 Vitrine 品牌占位贴图。
- **杂志感 2D 文字图层**：在画布上直接拖拽排版、双击编辑文案，支持字重、字距、行高、对齐、描边与底衬；导出端与 DOM 预览共用同一垂直锚点，所见即所得。
- **两点动画与关键帧时间轴**：「设起始 / 设结束」一键生成两点相机动画；高级时间轴支持相机（位置 / 目标 / 焦距）、对象（位移 / 旋转 / 缩放）、文字（位置 / 不透明度 / 旋转）、环境旋转与背景不透明度轨道，内置 11 种缓动曲线与 10 个运镜预设。
- **多画幅与批量导出**：支持 `auto`、`16:9`、`9:16`、`1:1`、`4:5`、`3:4`、`21:9`、`4:3` 八种画幅实时锁定，画布与文字层锁在同一画幅框内，导出零拉伸；长边最高 4096px（尺寸自动取偶）；静帧支持 PNG / JPEG / WebP，视频支持 MP4 / WebM / GIF，并可一键批量导出 5 套常用社媒尺寸。
- **开放工程格式与无头 CLI**：工程保存为 `.vitrine.json`（向后兼容读取 `.artfan.json`）；`cli/vitrine-render.mjs` 在隐藏 Electron 窗口中复用同一套导出管线批量出图 / 出片。

## 47 款样机

以下模型 ID、中文名（`nameZh`）、英文名（`name`）与贴图槽位数量均逐一核对自 `src/three/registry.ts` 及各目录注册文件（`devices/index.ts`、`print/index.ts`、`packaging/index.ts`、`apparel/index.ts`、`collections/index.ts`）。「槽位」指可绑定图片或视频的材质槽数量；「核心可调」节选自模型真实 `params` 定义。

### 数码设备（10）

| 模型 ID | 中文名（`nameZh`） | 英文名（`name`） | 槽位 | 核心可调 |
| --- | --- | --- | :---: | --- |
| `device-phone-pro` | 旗舰直板手机 | Phone Pro | 1 | 机身配色与中框材质（钛/铝/玻璃）、镜头凸起、屏幕亮度（默认初始样机） |
| `device-phone-duo` | 横向折叠双屏手机 | Phone Duo | 2 | 外屏 + 展开内屏双槽位、折叠角度、显示铰链 |
| `device-phone-flip` | 竖向翻盖手机 | Phone Flip | 2 | 外屏小窗 + 内大屏、翻折角度、背板质感 |
| `device-tablet-pro` | 13 英寸平板 | Tablet Pro 13 | 1 | 妙控键盘套、侧吸手写笔、支架倾角 |
| `device-laptop-pro` | 14 英寸笔记本 | Laptop Pro 14 | 1 | 开合角度、键盘背光、机身配色 |
| `device-watch-ultra` | 49mm 运动手表 | Watch Ultra 49 | 1 | 海洋 / 回环 / 皮革表带款式、表壳与表带配色 |
| `device-monitor-studio` | 27 英寸 5K 显示器 | Studio Monitor 27 | 1 | 支架高度、俯仰角度、机身配色、屏幕亮度 |
| `device-glass-card` | 悬浮毛玻璃卡片 | Glass Card | 1 | 玻璃色调与磨砂程度、3:4 / 1:1 / 9:16 / 16:9 卡片比例、层叠张数与厚度 |
| `device-floating-screens` | 悬浮手机与 UI 卡片 | Floating UI Stage | 5 | 手机主屏 + 4 张悬浮卡片、展开间距、卡片数量、漂浮相位 |
| `device-retro-computer` | 复古 CRT 一体机 | Retro CRT All-in-One | 1 | 四色机身（奶油白/暗夜黑/蜜桃粉/薄荷绿）、机身宽高纵深、屏幕球面弧度与亮度、音量旋钮角度、ABS 表面粗糙度、电源指示灯 |

### 平面印刷（15）

| 模型 ID | 中文名（`nameZh`） | 英文名（`name`） | 槽位 | 核心可调 |
| --- | --- | --- | :---: | --- |
| `print-poster-hand` | 双手持握海报 | Hand-Held A2 Poster | 1 | 纸张卷曲度、纸张底色、显示雕塑手部与手部色调 |
| `print-poster-wall` | 胶带贴墙海报 | Washi-Taped Wall Poster | 1 | 胶带款式（和纸/牛皮/酸柠/透明）、胶带数量、纸张起伏、墙面颜色 |
| `print-magazine-open` | 摊开独立杂志 | Open Indie Magazine | 2 | 左页与右页独立版面、摊开角度、页面弧度、内页纸色 |
| `print-book-hardcover` | 精装画册 | Hardcover Art Book | 3 | 封面 / 书脊 / 腰封三槽位、布面/特种纸/皮革封面、书籍厚度、烫金色泽 |
| `print-business-card` | 名片叠放组 | Business Card Stack | 2 | 正反面双槽位、叠放张数与扇形错位、棉纸/黑卡/牛皮材质、刷边颜色 |
| `print-vinyl-sleeve` | 黑胶唱片封套 | 12" Vinyl Sleeve | 3 | 封套正面 / 背面 + 碟心圆标、唱片抽出比例、经典黑胶或彩胶材质、封套做旧 |
| `print-tote-bag` | 帆布手提袋 | Canvas Tote Bag | 1 | 帆布颜色、袋身宽高、提手长度、袋身鼓胀程度 |
| `print-billboard-street` | 街头海报墙 | Street Poster Wall | 4 | 4 个海报位、单幅/双联/四宫格版式、重叠程度、灯箱背光、墙面质感 |
| `print-gallery-frame` | 画廊装裱画框 | Gallery Picture Frame | 1 | 原木/胡桃/哑黑/拉丝银铝框、框条与卡纸宽度、斜靠角度 |
| `print-hanging-banner` | 悬挂展览吊旗 | Hanging Exhibition Banner | 1 | 三种幅面比例、布料垂坠摆动、挂杆工艺 |
| `print-lightbox` | 超薄 LED 灯箱 | Slim LED Lightbox | 1 | 边框工艺（哑黑铝/氧化银/香槟金/白烤漆）、框宽、背光亮度、面板仰角、防眩光覆面 |
| `print-poster-triptych` | 三联装裱海报 | Gallery Poster Triptych | 3 | 左/中/右三联独立画面、画框材质与框宽、卡纸衬边与颜色、联间净距、扇形内扣、纸张微卷 |
| `print-magazine-cover` | 立式杂志封面陈列 | Standing Magazine Cover Display | 3 | 封面 / 书脊 / 封底三槽位、封面宽高与书脊厚度、封面微启角与页角卷曲度、后仰陈列角、封面工艺与内页纸色 |
| `print-table-tent` | 桌面三角立牌 | Triangular Table Tent Card | 2 | 正反双面 2:3 贴图、牌面宽度与整体高度、面板倾角、印刷版式（留白边框 / 满版细边）、卡纸工艺与颜色 |
| `print-paper-folder` | 棉纸双折文件夹 | Cotton Paper Presentation Folder | 1 | 1:√2 封面贴图、开合角度（0–135°）、插袋容量深度与对折舌片开关、单页宽度与文件夹高度、纸张自然微弓与封面留白边距、纸张工艺/颜色与棉纤维凹凸 |

### 包装器物（13）

| 模型 ID | 中文名（`nameZh`） | 英文名（`name`） | 槽位 | 核心可调 |
| --- | --- | --- | :---: | --- |
| `pack-serum-pump` | 真空精华按压瓶 | Serum Pump Bottle | 1 | 环绕标签、磨砂/亮面玻璃或陶瓷瓶身、泵头金属工艺、液位与透明外盖 |
| `pack-dropper-bottle` | 滴管精油瓶套装 | Dropper Bottle & Carton | 3 | 瓶身标签 + 纸盒正/侧面、玻璃色泽与液体颜色、滴管盖工艺、显示纸盒 |
| `pack-cream-jar` | 面霜罐 | Cream Jar | 2 | 罐身标签 + 盖顶贴图、玻璃/陶瓷/亚克力材质、木纹或金属盖、盖顶造型 |
| `pack-cosmetic-tube` | 洗面奶护手霜软管 | Cosmetic Squeeze Tube | 1 | 管身正面贴图、哑光/亮面/珠光表面、挤压变形、翻盖或旋盖 |
| `pack-beverage-can` | 330ml 精酿易拉罐 | Craft Beverage Can 330ml | 1 | 全包罐身贴图、罐盖颜色工艺、拉环显隐、冷凝水珠开关 |
| `pack-rigid-box` | 天地盖礼盒 | Rigid Lid & Base Gift Box | 3 | 盒盖顶面/侧面 + 内衬卡纸、开盖高度、烫金工艺、缎带蝴蝶结 |
| `pack-mailer-box` | 飞机盒快递瓦楞盒 | Corrugated Mailer Box | 3 | 盒盖/前插舌/侧面印刷、S / M / L 盒型尺寸、开盖角度、纸张色调 |
| `pack-pouch-bag` | 自立咖啡豆袋 | Stand-up Coffee Pouch | 2 | 袋身正反面、牛皮纸/哑光膜/铝箔/透明材质、填充饱满度、单向排气阀 |
| `pack-candle-jar` | 香薰蜡烛杯 | Scented Candle Jar | 1 | 杯身标签、琥珀玻璃/磨砂/陶土材质、蜡体颜色、原木/胡桃/黑铁杯盖 |
| `pack-coffee-pouch` | 八边封自立咖啡袋 | Flat-Bottom Coffee Pouch 500g | 2 | 正/背面双贴图、哑光/柔光/牛皮材质、袋身配色与饱满度、贴图工艺、封口压条与单向排气阀 |
| `pack-paper-cup` | 外带咖啡纸杯 | Takeaway Paper Coffee Cup 16oz | 2 | 杯身与杯套双环绕贴图、纸杯质感与底色、杯盖款式与颜色、隔热杯套开关与配色 |
| `pack-perfume-bottle` | 方形厚底香水瓶 | Square Glass Perfume Flacon | 1 | 3:4 正面标签、瓶身宽度/整体高度与厚底玻璃、玻璃工艺与色泽、香水液色与液位高度、金属喷头工艺与外盖开关、标签工艺（不干胶厚纸标 / 瓶身直印） |
| `pack-shopping-bag` | 精品纸质购物袋 | Boutique Paper Shopping Bag | 2 | 正/反双面 4:5 贴图、袋身宽度/总高（含提手）/侧宽深度与风琴折内折、袋身饱满度、纸张工艺与袋身颜色、棉绳/缎带提手与拱高/颜色、气眼五金 |

### 服饰配件（4）

| 模型 ID | 中文名（`nameZh`） | 英文名（`name`） | 槽位 | 核心可调 |
| --- | --- | --- | :---: | --- |
| `wear-hoodie-ghost` | 幽灵模特连帽卫衣 | Ghost Hoodie | 3 | 前胸 / 后背 / 袖臂印花、面料配色、水洗做旧、蓬松度、下摆规格线 |
| `wear-tee-flat` | 重磅平铺 T 恤 | Heavyweight Tee | 2 | 正面与背面印花、立体悬浮或平铺俯视摆放、褶皱强度、卷袖 |
| `wear-cap` | 六片式棒球帽 | 6-Panel Cap | 2 | 前片图案 + 侧面织唛、帽冠/帽檐/压线配色、帽檐弯度 |
| `wear-hang-tag` | 服装吊牌组 | Hang Tag Set | 2 | 主牌与副牌正面贴图、卡纸与蜡绳颜色、绳长、摆动角度 |

### 场景装置（5）

| 模型 ID | 中文名（`nameZh`） | 英文名（`name`） | 槽位 | 核心可调 |
| --- | --- | --- | :---: | --- |
| `set-clay-arch` | 素白陶土拱门阶梯 | Clay Arch Steps | 0 | 错落 / 对称 / 极简构图、拱门数量、陶土色系、主展台高度 |
| `set-stone-podium` | 原石水磨石展台组 | Stone Podium Set | 0 | 水磨石/清水混凝土/洞石/玄武岩材质、展台数量、散布间距、高度缩放 |
| `set-dune-stage` | 暖沙丘陵舞台 | Dune Stage | 0 | 暖沙/粉橘/月白沙色、沙丘高度、风纹强度、圆台数量 |
| `set-gallery-wall` | 画廊墙角 | Gallery Corner | 0 | 小方瓷砖/微水泥/乳胶漆墙面、轨道射灯、地面材质、空间尺寸 |
| `set-stair-niche` | 建筑壁龛与阶梯 | Stair & Niche | 0 | 陶土色系、壁龛深度、层板数量、左右镜像 |

> 场景装置（`set-*`）为纯空间陈设模型，本身不带贴图槽位（`0` 槽位），用来搭配手机、海报、瓶罐或服饰构建完整橱窗构图。6 套官方场景预设（4 套静态 + 2 套动态）可在左侧「预设」页一键载入。

## 下载与安装

从 GitHub Releases 页面获取对应平台的安装包：

**https://github.com/luoboruodai/vitrine-mockup-studio/releases**

`package.json` 中的产物命名模式为 `${productName}-${version}-${os}-${arch}.${ext}`（即 `Vitrine-1.0.0-<os>-<arch>.<ext>` 形式），具体文件名以 Release 页面实际上传的资产为准。

| 平台 | 架构 | 包类型 | 说明 |
| --- | --- | --- | --- |
| macOS | Apple Silicon（arm64） | `.dmg` / `.zip` | 拖拽 `Vitrine.app` 到「应用程序」文件夹（或解压后移动） |
| macOS | Intel（x64） | `.dmg` / `.zip` | 同上，适用于 Intel Mac |
| Windows | x64 | NSIS 安装版（`.exe`） | 非一键安装向导，可自选安装目录，创建桌面与开始菜单快捷方式 |
| Windows | x64 | 便携版 portable（`.exe`） | 单文件直接运行，无需安装，不写入安装目录 |

> **重要：代码签名与首次打开放行说明（请务必阅读）**
>
> - **macOS（ad-hoc 签名、未经 Apple 公证）**：当前安装包使用 **ad-hoc 签名**（`identity: "-"`，`hardenedRuntime: false`），**没有 Apple Developer ID 证书签名，也未经 Apple 公证**。从网上下载或隔空投送后带有隔离属性时，首次打开可能提示「无法验证开发者」或「已损坏」。请任选一种方式放行：
>   1. 在「应用程序」中 **右键点击 `Vitrine.app` →「打开」**，在弹出的对话框中再点一次「打开」（或在「系统设置 → 隐私与安全性」底部点击「仍要打开」）；
>   2. 或在终端执行（将 App 拖入「应用程序」后）：
>      ```bash
>      xattr -cr /Applications/Vitrine.app
>      ```
>      执行后再正常双击启动即可。
> - **Windows（未代码签名）**：当前安装包未购买 OV/EV 代码签名证书。首次运行若弹出蓝色 SmartScreen「Windows 已保护你的电脑」窗口，点击「**更多信息 → 仍要运行**」即可继续安装或运行便携版。

**当前验证边界（如实说明）**：47 款模型已在 macOS Electron 实机开发环境中逐一渲染验证通过；Windows 安装包已能构建，但**尚未在真实 Windows 机器上运行验证**。MP4 / WebM / GIF 视频导出依赖运行环境的 WebCodecs 编码器支持（应用内会实时探测并提示当前可用格式，详见「技术栈」与 `CHANGELOG.md`）。

## 快速上手

> 界面文案当前为简体中文；模型 ID、工程字段与 CLI 参数均使用英文，便于脚本与跨语言协作。

1. **挑选样机**：左侧「样机库」按五大类浏览或搜索，点击卡片或拖拽到画布添加样机（默认初始样机为 `device-phone-pro` 旗舰直板手机）。也可以在「预设」页直接载入 6 套官方场景预设。
2. **导入素材与贴图**：把图片（`png / jpg / jpeg / webp / gif / svg / avif`）或视频（`mp4 / webm / mov`，具体画面解码取决于本机 Chromium 支持的编码格式）直接拖进窗口，或在右侧检查器的媒体槽位选择文件。随后在槽位卡片上调整适配方式（`cover` / `contain` / `stretch`）、偏移、缩放、旋转、圆角与透明度。
3. **布置摄影棚与文字**：在右侧「场景」面板选择 8 套灯光环境之一，调整背景、地面材质、焦距与景深、后期参数；通过文字面板添加 2D 文字图层，在画布上拖拽位置、双击改字（`Cmd/Ctrl + Enter` 提交，`Esc` 取消）。所有处理均在本地完成，不上传素材。
4. **编排动画**：底部时间轴可一键「设起始 / 设结束」做两点相机动画，或展开高级时间轴为相机、对象、文字、环境打关键帧；也可在底部时间轴面板（Timeline Dock）直接选用 10 个内置运镜预设，按 `空格` 预览播放。
5. **锁定画幅并导出**：在顶栏或导出弹窗选择目标画幅（如小红书常用的 `3:4` / `4:5`，或 `9:16` 竖屏、`16:9` 横版），画布会按比例锁定构图。按 `Cmd/Ctrl + E` 打开导出弹窗，选择静帧（PNG / JPEG / WebP）或视频（MP4 / WebM / GIF，界面会标注当前环境可用的格式）导出；「社媒批量」可一键输出 16:9、1:1、9:16、4:5、3:4 五张图，完成后自动恢复原画幅。
6. **保存工程**：`Cmd/Ctrl + S` 保存为 `<作品名>.vitrine.json`（`version: 1` 的 JSON 文档）。再次打开时同时支持 `.vitrine.json` 与旧版 `.artfan.json`；若要无头批量渲染，请先在工程里把 `timeline.duration` 调成想要的视频时长。

## 无头 CLI

无头 CLI 入口为 `cli/vitrine-render.mjs`（`npm run cli` 等价于 `node cli/vitrine-render.mjs`）。它会启动本机 `node_modules` 中已安装的 Electron，以**隐藏窗口**加载构建产物，复用与界面完全一致的 `src/export` 导出管线（含 3D 场景、材质、灯光与 2D 文字合成），完成后自动退出并清理临时任务单。

**前置条件**：先执行 `npm install` 与 `npm run build`，确保存在 `dist/index.html` 与 `dist-electron/main.js`。CLI 不启动 Vite 开发服务器。Linux 无图形环境需使用 `xvfb-run -a` 包裹命令。

```bash
# 默认出 16:9 / 1:1 / 9:16 / 4:5 四个 PNG，长边 2160
node cli/vitrine-render.mjs --project ./我的海报.vitrine.json --out ./out

# 只出 3:4 与 4:5，长边 1600（同时兼容读取旧 .artfan.json 工程）
node cli/vitrine-render.mjs -p ./旧工程.artfan.json -o ./out --sizes 3:4,4:5 --long-edge 1600

# 9:16 与 16:9 的 30fps MP4 动画（时长取自工程 timeline.duration）
node cli/vitrine-render.mjs -p ./产品动画.vitrine.json -o ./out --format mp4 --sizes 9:16,16:9 --fps 30 --long-edge 2160

# 透明背景 WebP 与透明 WebM（VP9 alpha）
node cli/vitrine-render.mjs -p ./手机壳.vitrine.json -o ./out --sizes 1:1 --format webp --transparent
node cli/vitrine-render.mjs -p ./产品动画.vitrine.json -o ./out --format webm --transparent --long-edge 1080

# CI / 脚本预检与 JSON 输出（--dry-run 不启动 Electron）
node cli/vitrine-render.mjs -p ./海报.vitrine.json -o ./out --dry-run
node cli/vitrine-render.mjs -p ./海报.vitrine.json -o ./out --format png --json > result.json
```

**常用参数速查**（完整参数与协议见 [`cli/README.md`](cli/README.md)）：

| 参数 | 默认值 | 说明 |
| --- | --- | --- |
| `--project, -p <path>` | 必填 | 工程文件路径（`.vitrine.json` 或 `.artfan.json`，需为 `version: 1` 且含 `scene`） |
| `--out, -o <dir>` | 必填 | 输出目录，不存在时自动创建 |
| `--sizes, -s <list>` | `16:9,1:1,9:16,4:5` | 逗号分隔画幅：`auto / 16:9 / 9:16 / 1:1 / 4:5 / 3:4 / 21:9 / 4:3` |
| `--format, -f <fmt>` | `png` | `png / jpg / jpeg / webp / mp4 / webm / gif` |
| `--long-edge <px>` | `2160` | 导出长边像素（`16`~`4096`），宽高强制取偶 |
| `--fps <n>` | `30` | 视频帧率（1~60）；GIF 内部上限 15fps、长边 ≤720、总帧数 ≤300 |
| `--quality <0..1>` | `0.92` | 质量系数，作用于 `jpeg / webp / mp4 / webm` |
| `--transparent` | 关闭 | 保留透明：支持 `png / webp / webm`（VP9 alpha）与 `gif`（1-bit 二值透明）；`jpg / jpeg / mp4` 自动铺场景底色 |
| `--name <prefix>` | 工程名 | 文件名前缀，输出为 `<前缀>-<画幅>.<扩展名>`（如 `海报-9x16.png`） |
| `--timeout <sec>` | 图片 `300` / 视频 `900` | 超时秒数，超时终止子进程并返回 `124` |
| `--json` / `--dry-run` | 关闭 | JSON 摘要输出 / 仅校验并打印渲染计划（不启动 Electron） |

**退出码**：

| 退出码 | 含义 |
| :---: | --- |
| `0` | 全部任务渲染成功（或 `--help` / `--dry-run` 正常执行） |
| `1` | 参数错误、工程文件不存在或格式无效、渲染进程异常退出、渲染失败或输出未生成 |
| `2` | 缺少构建产物（`dist/index.html`、`dist-electron/main.js`）或缺少本机 Electron 可执行文件 |
| `124` | 渲染超时（超过 `--timeout` 秒数） |

**向后兼容**：旧脚本仍可调用 `node cli/artfan-render.mjs ...`（兼容转发 shim，会在 stderr 打印一行弃用提示并原样透传参数与退出码）。主进程同时兼容读取旧 `--artfan-*` 命令行参数与 `ARTFAN_*` 环境变量，新脚本请统一使用 `cli/vitrine-render.mjs` 与 `VITRINE_*` 环境变量。

## 快捷键

`⌘` 代表 macOS 的 `Command`，`Ctrl` 代表 Windows 的 `Ctrl`；输入框聚焦时不会抢占文字输入快捷键。

| 快捷键 / 操作 | 功能 |
| --- | --- |
| `空格` | 播放 / 暂停动画 |
| `⌘ / Ctrl + O` | 打开工程（`.vitrine.json`，兼容 `.artfan.json`） |
| `⌘ / Ctrl + S` | 保存工程（`.vitrine.json`） |
| `⌘ / Ctrl + E` | 打开导出弹窗 |
| `⌘ / Ctrl + Z` / `⇧ + ⌘ / Ctrl + Z` | 撤销 / 重做场景操作 |
| `H` | 隐藏 / 显示全部悬浮界面（HUD） |
| `⌘ / Ctrl + Shift + H` | 通过原生菜单快速隐藏 / 显示 HUD |
| `?` 或 `⌘ / Ctrl + /` | 打开快捷键与帮助弹窗 |
| `Esc` | 关闭弹窗 / 取消文字编辑 |
| `Delete` 或 `Backspace` | 删除选中的样机或文字图层（已锁定对象除外） |
| 左键拖拽 / 右键拖拽 / 滚轮 | 旋转视角 / 平移视角 / 缩放视角 |
| 拖拽文字、双击文字、`⌘ / Ctrl + Enter` | 移动文字图层、进入编辑、提交文字内容 |
| `Alt + 拖拽关键帧` | 关闭帧吸附，自由微调关键帧时间 |
| 右键点击关键帧 | 删除该关键帧 |
| `Shift` / `Alt` + 拖动滑块（或步进数字框） | 步进 ×10 粗调 / 步进 ×0.1 精调 |
| 拖拽文件到窗口 | 导入图片或视频素材到素材库 |

## 开发与构建命令

**环境要求**：Node.js ≥ 22.15（建议 LTS；`tests/alias-hooks.mjs` 使用 Node 内置 `module.registerHooks`），npm 随 Node 安装。

```bash
npm install
npm run dev        # 同时启动 Vite（http://127.0.0.1:5179）与 Electron
```

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 并行启动 Vite 开发服务器与 Electron（自动先编译 `electron/`） |
| `npm run dev:renderer` | 仅启动 Vite 渲染层服务（浏览器预览，工程保存/打开降级为下载与文件选择） |
| `npm run dev:electron` | 编译主进程后直接运行 `electron .`（不带 Vite 服务，加载已有构建产物；联调请用 `npm run dev`） |
| `npm run typecheck` | 渲染层与主进程 TypeScript 类型检查（`tsc --noEmit`） |
| `npm test` | 运行 Node 原生测试：CSS 与 IPC 契约对账、品牌守卫、缓动、贴图排布、模型注册表、采样器、画幅计算与渲染护栏 |
| `npm run build` | 完整生产构建：`typecheck` + `vite build`（输出 `dist/`）+ 主进程编译（输出 `dist-electron/`） |
| `npm run pack:mac` | 快速打包 macOS 未压缩 `.app` 目录（`--dir`），用于检查包结构 |
| `npm run dist:mac` | 构建并打包 macOS DMG + ZIP（arm64 + x64），输出到 `release/` |
| `npm run dist:win` | 构建并打包 Windows NSIS 安装包 + 便携版（x64），输出到 `release/` |
| `npm run dist:all` | 按脚本定义打包 mac arm64 DMG 与 win x64 NSIS（其余组合请用 `dist:mac` / `dist:win`） |
| `npm run cli -- --help` | 查看无头批量渲染 CLI 帮助 |

## 工程结构

```text
├── build/                    # 应用图标（icon.svg / png / icns / ico）、社交预览图、mac entitlements
├── cli/
│   ├── vitrine-render.mjs    # 无头批量渲染 CLI 主入口
│   ├── artfan-render.mjs     # 旧入口兼容转发 shim
│   └── README.md             # CLI 详细文档（含英文速查）
├── docs/
│   └── CONTRACTS.md          # 模块边界、跨席位接口签名、IPC 与 CSS 契约
├── electron/                 # Electron 主进程、preload（contextBridge）、共享 IPC 类型与菜单
├── src/
│   ├── types/scene.ts        # 全局场景、素材槽位、时间轴、导出与 VitrineBridge 类型契约
│   ├── store/                # Zustand 场景状态、撤销/重做历史、.vitrine.json 工程读写
│   ├── three/
│   │   ├── registry.ts       # 汇总 ALL_MODELS（5 类 47 款）与 CATEGORY_LABELS
│   │   ├── devices/          # 数码设备样机（10）：本目录 9 款 + collections/ 中 1 款
│   │   ├── print/            # 平面印刷样机（15）：本目录 10 款 + collections/ 中 5 款
│   │   ├── packaging/        # 包装器物样机（13）：本目录 9 款 + collections/ 中 4 款
│   │   ├── collections/      # 扩展陈列样机（10：灯箱 / 三联海报 / 咖啡袋 / 纸杯 / 香水瓶 / 购物袋 / 杂志封面 / 三角立牌 / 复古 CRT 一体机 / 棉纸文件夹）
│   │   ├── apparel/          # 服饰配件（4）与场景装置（5）样机
│   │   ├── materials/        # 18 种 PBR 材质预设、程序化纹理与色卡工具
│   │   ├── media/            # 媒体导入、纹理缓存、贴图排布（cover/contain/stretch）
│   │   └── stage/            # R3F 画布、Lightformer 环境、相机、背景穹顶、地面与后期
│   ├── anim/                 # 关键帧轨道、11 种缓动、采样器与 10 套运镜预设
│   ├── export/               # 静帧、MP4/WebM/GIF、文字合成、画幅尺寸与社媒批量导出
│   ├── ui/
│   │   ├── kit/              # 基础设计系统组件（Panel / Slider / ColorField / Modal 等）
│   │   └── panels/           # 顶栏、左侧库、右侧 Inspector、时间轴、导出与帮助弹窗
│   ├── presets/              # 官方场景预设出口（OFFICIAL_PRESETS）
│   ├── cli-runner/           # 渲染进程侧无头任务执行器（runCliJob）
│   ├── App.tsx               # 画幅锁定舞台与悬浮 HUD 布局
│   └── main.tsx              # 渲染入口与 GPU 纹理清理回调注入
├── tests/                    # node:test 测试、契约护栏与品牌守卫
├── CHANGELOG.md              # 版本更新日志（Keep a Changelog）
├── LICENSE                   # MIT License
└── package.json              # 脚本、依赖与 electron-builder 打包配置
```

## 技术栈

| 层级 | 技术选型 |
| --- | --- |
| 桌面运行时与打包 | Electron 45（`^45.8.2`）、electron-builder 26（`^26.18.0`） |
| UI 与状态管理 | React 19（`^19.3.0`）、Zustand 5、Immer、lucide-react |
| 3D 引擎与后期 | Three.js 0.187（`^0.187.0`）、React Three Fiber 9、drei、postprocessing / `@react-three/postprocessing` |
| 语言与构建 | TypeScript（`^7.1.2`）、Vite 8（`^8.4.6`） |
| 媒体编码与封装 | WebCodecs（H.264 / VP9 / AV1 / VP8 编码能力探测）、Mediabunny、mp4-muxer、webm-muxer、gifenc |
| 测试 | Node 原生测试运行器 `node:test`（配合 `tests/alias-hooks.mjs` 解析 `@/` 别名） |

架构要点：全部模型与 8 套环境光均为纯代码生成，运行时不下载外部模型或 HDRI 文件；世界单位为厘米（cm），旋转对外用度；安全基线为 `contextIsolation: true`、`nodeIntegration: false`，渲染层只能通过 `window.vitrine` 白名单桥调用原生能力。视觉基调采用墨底 `#0c0c0e`、骨白 `#f2efe9` 与唯一酸柠强调色 `#d8ff4a`。

## 路线图

以下条目为规划方向，**尚未在当前版本交付**：

- [ ] Apple Developer ID 正式签名 + 公证（notarization），免除首次手动放行
- [ ] Windows OV/EV 代码签名与 SmartScreen 信誉建设
- [ ] Windows 实机安装版 / 便携版运行验证与跨平台视频编码兼容性矩阵
- [ ] 基于 `electron-updater` 的应用内自动更新
- [ ] 更多垂直行业样机与材质包（书刊装帧、线香香氛、户外灯箱等）及自定义模型导入探索
- [ ] 场景预设 / 工程模板分享机制

## License

本项目以 **MIT License** 开源，著作权归 `luoboruodai`（2026）所有。完整条款见 [`LICENSE`](LICENSE)。

- 更新历史见 [`CHANGELOG.md`](CHANGELOG.md)
- 模块与接口契约见 [`docs/CONTRACTS.md`](docs/CONTRACTS.md)
