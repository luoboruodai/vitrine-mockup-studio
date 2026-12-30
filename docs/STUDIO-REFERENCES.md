# STUDIO-REFERENCES — 样机与影棚参考只读调研

> 调研席位：7（影棚与样机参考调研）。本文件是该席位唯一写入的文件。
> 调研时间：2026-12-29 UTC（本地 2026-12-30）。
> 合规边界：全程只读公开页面；未登录、未付费、未下载 PSD/模板等第三方资源、未上传文件、未修改账号；未操作用户浏览器；未提取、记录任何 Cookie、令牌或密钥。所有网络请求均设超时（公开网页 ≤15s，X 走官方公开 oEmbed 串行请求且每条 ≤12s）。用户截图与一张公开商品预览图仅在本地查看，**未复制进仓库、未对外传输**。下文所有 URL 均已去除查询参数与跟踪参数。

---

## 0. 证据分级与阅读约定

| 标记 | 含义 |
| --- | --- |
| `[实读-网页]` | 本次 curl 或 WebFetch 真实请求公开 HTML / `robots.txt` 成功（HTTP 200），提取了正文、meta 或控件文本；除特别说明外**未点击页面交互按钮** |
| `[实读-oEmbed]` | 通过 X 官方公开嵌入接口 `publish.twitter.com/oembed` 串行请求返回 HTTP 200，拿到真实作者、日期、正文片段与 `t.co` 短链。**超长推文会被平台以 `…` 截断，只代表可见部分** |
| `[交叉核实]` | 从 oEmbed 提取的 `t.co` 短链经 `curl -I` 解析 301 `Location` 到真实目标 URL，再实读目标站 HTTP 200 页面交叉比对 |
| `[实读-图示]` | 本次直接用视觉读取了图片像素内容（仅限：① 用户附件截图；② Mockup Lab 官网公开商品预览 JPG） |
| `[截图可见]` | 仅出现在用户提供的截图里，不能单独等同于线上原帖事实 |
| `[不可达/部分不可读]` | 遇到登录墙、Cloudflare 人机挑战、反爬验证或页面不存在；已按约束停止重试，未绕过 |

**方法说明（避免常见误读）：**
- X 的网页正文直接 curl 会 301 或要求 JS/登录；本次改用官方公开 oEmbed 成功核实全部 6 条指定推文的真实存在性与作者/日期/开头正文。oEmbed 的 HTML 会把行尾链接的 `<a>` 放在 `<br>` 之前，因此 `basit_designs` 等推文的「文案 ↔ URL」配对**以目标站 HTTP 200 实读到的 meta 语义交叉确认**，而不是机械按 HTML 相邻标签猜配。
- `t.co` 短链只做了响应头跳转解析（不跟随下载正文），不触碰登录态。
- 下文对 Vitrine 的参数建议均引用了仓库真实字段（只读查看 `src/types/scene.ts`、`src/three/stage/hdriPresets.ts`、`src/three/registry.ts`）。**所有推荐数值都是基于参考证据给出的起点建议，本次未跑渲染、未跑构建/测试、未启动 Electron 实测。**

---

## 1. 总体结论速览

1. **6 条指定 X 推文全部通过官方公开 oEmbed 核实存在**（HTTP 200，作者与日期明确），但 5 条长文/多链接推文的尾部被 oEmbed 省略号截断；推文原生图片/视频未绕过 X 前端直接抓取。
2. **用户截图与 `soltwagner/1999139518851469726`（2025-12-11）同源**：oEmbed 前 5 条短链解析结果与截图前 5 个域名完全一致（`icoon.co`、`mocku.co`、`mockuply.pro`、`minimalmockups.com`、`akoyamockups.com`）。截图下半部分的简体中文（「用于原型与设计素材的最佳资源」等）是截图附加的翻译，不是英文原推正文；且其中存在机翻错误——把 **mockup 误译成「模型 / 模型图」**（如 `Mocku.co → AI 模型生成器`）。Vitrine 的 UI 文案应统一用**「样机 / 效果图」**，避免与 3D model「模型」混淆。
3. **这份 2025-12 的旧清单已明显过时，不能直接照搬进产品或文档推荐外链**：
   - `mockuply.pro`：已变成**域名出售停放页**（HTTP 200，但 meta 写明 `This domain may be for sale`，引用 abovedomains 停放脚本），不是样机工具。
   - `raytracing.io`：已**失效并被跳转至无关赌博内容**（跨域多次跳转后 canonical 指向 `expatriate.travel` 的无关路径，页面标题为印尼语 `EDATOTO` 赌博站内容）。**切勿访问、收录或推荐该域名**。
   - `akoyamockups.com`：被反爬人机验证拦截（curl 与公开 `products.json` 均 403 / 验证页），仅能从脚本与样式变量确认是 **Shopify** 站点，未拿到可读品类/商品列表。
   - `need3d.ru`：实测是俄语**免费 3D 插画/PNG 素材库**，不是截图标签所说的 Mockups 样机站。
4. **真正高价值、本次拿到完整实读证据的参考源**：
   - `recraft.ai/mockup-generator`（公开功能页，替代需登录的 `/home`）：同画布多品类、模板三入口、拖拽贴合、300 DPI 导出表述。
   - `mockuplab.shop`（Mockup Lab 官方商城）：完整品类计数、商品详情结构、授权分层、「Complete the presentation」套系交叉推荐，以及 L 形转角发光屏的官方公开预览图（与 `xpg0970` 的灯箱提示词在引用链上直接关联且画面特征高度吻合）。
   - `thumb.craftwork.design`（Thumb）：DOM 里完整可读的面板控件分组（Layouts / Images / Shadow / Style / Size & Position / Download），可直接转化为本工具 UI 与导出细节建议。
   - `mocku.co`（Mocku）：100+ 具名 `Style References` 风格库（场景材质 + 光影氛围打包），以及首页实见的 `Coffee Bean Bag` 咖啡袋样机。
   - `ls.graphics`、`wannathis.one`、`minimalmockups.com`、`mockups.digital`：分类计数、筛选标签、场景化命名、裁剪与导出流程的实证样本。
5. **不可达项已明确隔离**：小红书 `6aeaac8d000000001a032310`（花叔帖）公开直链两次均返回「小红书 - 你访问的页面不见了」；`supply.family` 首页、站点地图与公开商店 API 均被 Cloudflare 挑战拦截（403）；`recraft.ai/home` 307 跳转登录页（Keycloak）。上述三处**内部画面/正文均未核实，下文不做任何编造**。

---

## 2. 六条去重 X 推文逐条核实

### 2.1 `basit_designs/2136125287779774902`
- 状态：`[实读-oEmbed]` HTTP 200；作者 **Basit A. Khan (@basit_designs)**；日期 **December 24, 2026**。
- 可见正文（oEmbed 保留部分）：
  > Worthy tools for designers 🫶 [链接1]
  > Unlimited gradients and animated backgrounds [链接2]
  > Turn your static images into a motion presentation. [链接3]
  > Absolute banger mockup tool. [链接4]
  > Design systems, on… （此处被 oEmbed 截断）
- 短链解析（`[交叉核实]` 目标站 HTTP 200 实读 meta）：
  - 链接1 `t.co/8FFlySAn7u` → `https://grainient.supply/`
  - 链接2 `t.co/3aXZ6TIrP4` → `https://aligncanvas.com/`
  - 链接3 `t.co/XCXSTDkL4K` → `https://ls.graphics/`
  - 链接4 `t.co/DLoFNdgw13` → `https://ds.gallery/`
  - 语义对应（按目标站实读 meta 确认，而非 oEmbed 标签位置）：
    - `grainient.supply` ↔ **Unlimited gradients and animated backgrounds**：title 为 `Unlimited Gradients, Animated Gradients and AI-Generated Backgrounds`，meta 写明 `1000+ gradients, animated gradients, grainy textures, and AI-generated backgrounds`。
    - `aligncanvas.com` ↔ **Turn your static images into a motion presentation**：title 为 `AlignCanvas — Turn images into 3D motion | 224 motion templates`，meta 写明 `224 templates, from 3D carousels to liquid glass. Export MP4, GIF or PNG`（og:description 另提 WebM 与 blur）。
    - `ls.graphics` ↔ **Absolute banger mockup tool**：样机工具（详见 4.6）。
    - `ds.gallery` ↔ **Design systems, on…**：title 为 `ds.gallery: Design systems and component libraries for Paper`（说明后半句是介绍 Paper 设计系统库，正文被截断）。
- 未核实部分：第 5 项完整文案与后续可能存在的更多工具（被 `…` 截断）；配图 `pic.twitter.com/UDYLm5NBsX` 画面未读取。
- 可落地经验：
  - **Grainient 的「渐变 + 颗粒肌理」**：Vitrine `BackdropState` 已有 `mode: 'gradient'`、`gradientType`（`linear`/`radial`）、`gradientAngle`、`gradientStops`、`grain` 字段，无需新做引擎就能内置一组克制的双色/三色平滑渐变预设，并给适量 `grain`（如 0.04–0.12）去色带，直接提升海报/灯箱底图的质感。
  - **AlignCanvas 的「静态图一键变 3D 动效模板」**：Vitrine 已有 `AnimatablePath`（含 `camera.position`、`camera.target`、`camera.focalLength`）与缓动枚举。可在不碰手动机位的前提下提供少量「运镜预设」（如缓慢推进、小角度环绕、横移视差），用户一键套用关键帧后再手动微调。

### 2.2 `WasimShips/2135393662125441124`
- 状态：`[实读-oEmbed]` HTTP 200；作者 **Wasim (@WasimShips)**；日期 **December 22, 2026**。
- 可见正文：
  > Your next design project gets easier when the right references, assets and tools are one tab away. 15 sites worth keeping in your bookmarks:
  > - Refs: launch video examples, measured shot by shot [t.co/nljBJUiXhJ]
  > - Jitter: a fast, simple motion design tool that runs in… （截断）
- 短链与附件解析：
  - `t.co/nljBJUiXhJ` → `https://refs.video/`（仅解析 301 目标 URL；**本次未抓取 refs.video 页面正文**，其功能描述仅引用推文原话 `launch video examples, measured shot by shot`）。
  - 另一个短链 `t.co/L78NOgnq6k` 解析为 `https://twitter.com/WasimShips/status/2135393662125441124/video/1` → **证实该推文附带原生视频**，15 个网站的完整清单很可能展开在后续正文或视频画面里。
- 未核实部分：其余 13 个网站名单（被 oEmbed 截断）；原生视频内容未读取（不绕过 X 播放页限制）。
- 可落地经验：
  - 推文强调 `measured shot by shot`（按镜头逐个测量/拆解参考）。映射到 Vitrine：机位预设不应只有「正面 / 侧面 / 俯视」这种模糊标签，而应带**可解释的镜头参数感**（等效焦距 mm、相对物体高度、俯仰角/方位角、目标点位置），与第 4 席位的 `frameForModel` 配合输出稳定可复现的构图。

### 2.3 `soltwagner/1999139518851469726`
- 状态：`[实读-oEmbed]` HTTP 200；作者 **Solt Wagner (@soltwagner)**；日期 **December 11, 2025**。
- 可见正文：`Best resources for mockups, design assets 👇` + 5 条列表链接，与截图前 5 行一一对应：
  1. `t.co/LZp2o31YhQ` → `https://icoon.co/`（截图第 1 行 `Icoon.co`）
  2. `t.co/LCZY6rNUco` → `https://mocku.co/`（截图第 2 行 `Mocku.co`）
  3. `t.co/OAzfY9hlTo` → `https://mockuply.pro/`（截图第 3 行 `Mockuply.pro`）
  4. `t.co/4En0sMLUM4` → `https://minimalmockups.com/`（截图第 4 行 `Minimalmockups.com`）
  5. `t.co/36ZTHBXQKx` → `https://akoyamockups.com/`（截图第 5 行 `Akoyamockups.com`）
- 截图核对（`[实读-图示]` 用户附件 `image.png` + `[截图可见]` 区分）：
  - 截图顶部显示 `Solt Wagner`、认证标、`@soltwagner · 2025年12月11日`、英文首句与 `Best resources for mockups, design assets` 完全一致；前 5 个域名也与 oEmbed 前 5 个短链完全一致，**可判定截图内容源自该推文**。
  - 截图第 6–11 行（`Raytracing.io`、`Thumb.craftwork.design`、`Wannathis.one`、`Need3d.ru`、`Ls.graphics`、`Mockups.digital`）在 oEmbed 截断范围之外，其「出现在原推第 6–11 位」属于 `[截图可见]`；但它们各自的**线上真实状态本次已逐站独立实读/验证**（见第 4 节）。
  - 截图底部有配图的上边缘一小条（暖色窗帘/室内），完整配图未显示；X 原图 `pic.twitter.com/PqjNfaBcCC` 未读取。
  - 截图内中文翻译块（`用于原型与设计素材的最佳资源` 等）为后期附加译文，且有把 mockup 译成「模型/模型图」的错误（见第 1 节）。

### 2.4 `xpg0970/2016313618904526979`（灯箱提示词，重点高价值）
- 状态：`[实读-oEmbed]` HTTP 200；作者 **神奇小喷菇AIGC (@xpg0970)**；日期 **January 28, 2026**。
- 可见正文（结构化提示词逆向）：
  > 好图！逆向了一下
  > 提示词，这次提示词组成元素更方便研究和改变量了：
  > [风格/媒介]: 商业展览空间摄影, 极简主义设计, 高对比度明暗, 16:9宽幅.
  > [概念]: 品牌展示灯箱装置，黑暗工业空间中的发光视觉焦点
  > [构图]: 从转角正面拍摄的L形灯箱. 相机位于转角中轴线，略低于灯箱中心高度.… （截断）
- 引用链交叉核实（这是本次灯箱证据链最完整的一条）：
  1. 该推内链接 `t.co/d5KbMQLI2o` 经 301 解析指向 **`https://twitter.com/mockup_lab/status/2016132719315497322`**（Mockup Lab 原推，说明 xpg0970 是在引用/回复 Mockup Lab 的图做提示词逆向）。
  2. 对 `mockup_lab/2016132719315497322` 串行请求官方 oEmbed → HTTP 200（`[实读-oEmbed]`，2026-01-27）：正文 `There it is, can get for 60cents` + 短链 `t.co/TGR0gxFU5X`、`t.co/ac3S1GKTaJ`、配图 `pic.twitter.com/WGuLNQIZmC`。
  3. 解析 `t.co/TGR0gxFU5X` → **`https://mockuplab.shop/product/screen-41ml-mockup`**（另一短链指向 Mockup Lab 2026-01-26 的前序推文 `2015809843374723266`，其 oEmbed 正文 `Waiting for publishing..`，本商品应为随后正式发布的款）。
  4. 实读该官方商品页（`[实读-网页]` HTTP 200，146 KB HTML）：
     - `og:title`：`Outdoor Digital Advertising Screen Photoshop Mockup 41ML | Mockup Lab`
     - 页面 H1/标题：`Outdoor Digital Advertising Screen Photoshop Mockup 41ML`；分类面包屑 `Mockups / Digital Screens / Screen 41ML Mockup`
     - 官方标称画布尺寸：**`5120 × 3584 px`**（比例 ≈ 1.43:1，接近 10:7）
     - 公开预览图地址（`og:image` 去参数后）：`https://files.mockuplab.shop/Screen%2041ML%20Mockup/Small/01_Screen-41ML-Mockup.jpg`
  5. 仅将该官网公开小预览 JPG 下载到 `/tmp` 做视觉查看（`[实读-图示]`，实测 1600×1070，比例 ≈ 1.50:1；**未下载 PSD、未复制进仓库**）。
- **证据边界（必须如实区分）**：xpg0970 原推配图 `pic.twitter.com/Q3kwASSu8U` 本身未直接读取；上述画面来自它通过链接明确关联的 Mockup Lab 同系列商品 `Screen 41ML Mockup` 的官网公开预览图，属于**引用链交叉核实的官方商品预览**，不是原推图片字节的直接证明。且画幅存在差异：提示词写 `16:9宽幅`，但官方 PSD 是 `5120×3584`（≈1.43:1）、预览图是 `1600×1070`（≈1.50:1）。
- **官方预览图视觉拆解（`[实读-图示]`）**：
  - **构图**：两块近似垂直相交的巨幅 LED/灯箱屏组成 **90° L 形转角装置**，竖向转角接缝位于画面横向约 44% 处（略偏左中），左侧屏面向左后方退远、右侧屏面向右后方延展并出血出画；镜头正对转角角平分线方向，**机位略低、接近平视微仰**，竖缝基本保持竖直（透视收敛很轻，未见夸张广角畸变）。装置顶面以上留出约 14% 高度的黑暗工业天花空间，地面占底部约 18–20%，视觉重心稳在中部偏下。
  - **光影**：整个空间环境光极暗，**屏幕自发光是唯一强主光源**。左屏为暖色平滑渐变（珊瑚橙/朱橙 → 柔粉 → 底部淡奶油色），右屏为冷色过渡（深蓝/钴蓝 → 青蓝 → 青绿 → 底部暖白/奶油色），冷暖两色在转角处直接碰撞，视觉冲击强但过渡极干净。深灰水泥地面上映出左红右蓝的**柔焦彩色倒影**（粗糙反射而非镜面），地面还能看到极淡的模糊人影/环境暗影。屏幕下沿有一条窄黑色边框/离地暗缝，把发光体与地面微微切开，增强悬浮精致感。顶部黑色钢梁、桥架与管线只露出微弱轮廓（高对比度明暗）。
  - **排版（双尺度对比）**：左屏左下方放**小号深灰无衬线品牌字组**（`Mockup Lab` + 日文 `モックアップラボ` 两行，左对齐，周围留大量负空间）；右屏底部放**超大号深灰片假名标题**（`モックアップ…`），字高接近屏高的 1/4 且**右侧故意裁切出血**。文字颜色用深灰黑而非纯白，在发光浅渐变底上对比柔和高级。
- 可落地经验（直接对应灯箱模型 `print-lightbox`、取景 `frameForModel`、影棚预设）：
  1. **灯箱必须「自发光 + 染地面」才像灯箱**：3D 中若只给贴图 diffuse 颜色、不开自发光（emissive），在暗场里会是一块灰塑料板。建议 `print-lightbox` 材质让贴图同时驱动自发光贴图/自发光色（强度 >1 才能自然触发后期 `bloom`），并配 `floor: 'reflective'` 的粗糙反射地面承接彩色倒影。
  2. **机位对准角平分线 + 略低机位 + 中长焦**：提示词明说「转角中轴线、略低于灯箱中心高度」，预览图也印证竖缝竖直、畸变很小。落地为默认机位时，对转角类模型方位角取转角平分线方向，相机高度略低于（或接近）屏面中心、目标点略抬，等效焦距建议 **35–45mm** 而非超广角。
  3. **画幅必须按实际 `aspect` 计算**：同一参考的提示词写 16:9、官方 PSD 是 1.43:1、预览图是 1.5:1，说明**不能把 16:9 写死进取景逻辑**；必须按第 4 席位契约 `frameForModel(object, camera, aspect)` / `frameForGroup(objects, camera, aspect)` 传入的真实宽/高比计算距离（水平 FOV 随 aspect 换算），默认留白保证两翼完整入画，同时允许用户手动推进成参考图那种边缘出血构图。
  4. **示例贴图用「双色温/冷暖平滑渐变 + 双尺度文字」**：比塞满小字更像展览装置。可在灯箱默认贴图里用左暖右冷（或单屏上下暖→奶油）渐变，搭配 `TextOverlayLayer`（已有 `fontSize`、`letterSpacing`、`align` 等字段）做「小号品牌落款 + 超大标题」的层级。

### 2.5 `theJeremyMura/2136726634166149285`
- 状态：`[实读-oEmbed]` HTTP 200；作者 **Jeremy Mura (@theJeremyMura)**；日期 **December 26, 2026**。
- 可见正文：
  > Your work looks better when it's shown in context.
  > These 6 sites are how I present logos, apps and websites to clients and in my portfolio.
  > Shots, LS Graphics, Artboard Studio, Rotato, Mockuuups and Liquid Mockups.
  > Want my full list of 200+ design resources? Link in the first… （截断）
- 短链/媒体：`t.co/p03vVD87wE` 为 `pic.twitter.com` 配图短链（配图未读取，故图片里是否还有额外界面细节未核实）。
- 核实边界：6 个名字（**Shots、LS Graphics、Artboard Studio、Rotato、Mockuuups、Liquid Mockups**）均由 oEmbed 正文确认。其中 **LS Graphics** 本次已独立实读官网 200（见 4.6）；**Rotato、Mockuuups** 在仓库既有文档 `docs/COMPETITIVE-RESEARCH.md` 中有早前调研记录（属仓库既有文档，非本次重抓）；**Shots、Artboard Studio、Liquid Mockups** 本次未抓取其网站，除推文提及名称外不做具体功能断言。
- 可落地经验：
  - 核心一句话是 **`Your work looks better when it's shown in context`**（放在语境里展示更好看）。对 Vitrine 的落地不是外链这些站，而是：
    - 用**场景语境预设**（画廊墙面、展台/拱门/石阶道具、工业暗厅）代替默认大白底孤立展示（对应 `MockupCategory` 中已有的 `'set'` 类：`场景道具：展台 / 拱门 / 沙丘 / 画廊墙 / 石阶`）。
    - 鼓励**组合套系呈现**：第 6 席位新建 `print-poster-triptych`（三联海报）正好契合「portfolio 套系展示」；配合 `frameForGroup` 让多模型组合一键居中入画。

### 2.6 `supply_family/2057839005170024816`
- 状态：`[实读-oEmbed]` HTTP 200；作者 **Supply Family (@supply_family)**；日期 **May 22, 2026**。
- 可见正文：
  > Our top mockup picks from new arrivals this week! 📦
  > By: Bendito Mockup, Furioso Mockups, Mockup Lab, Sedshop,co
  （`Sedshop,co` 为原文标点；配图 `pic.twitter.com/qWaWJ1Odev` 未读取。）
- 交叉印证：
  - 其中 **Mockup Lab** 与 2.4 的 `mockuplab.shop` 是同一创作者（其 X handle 为 `@mockup_lab`，官网页脚社交链接也指向 `https://x.com/mockup_lab`）`[交叉核实]`。
  - 与 `supply.family` 的 `robots.txt` 显示的 WooCommerce 商城架构一致（见 3.1）：Supply Family 是**聚合多个独立样机创作者/品牌的商城 + 每周上新策展**。
- 可落地经验：
  - 「每周上新精选（top picks from new arrivals）+ 按创作者/系列署名（By: …）」是样机库很好的组织方式。映射到 Vitrine 本地模型库（不搬运第三方资源）：侧栏样机可以引入**「编辑精选场景 / 套系搭配」分组**（如「咖啡品牌日出街」「展览转角装置」「街头海报三联」），把现有模型 + 推荐光影预设打包成一键场景，而不是只按品类平铺。

---

## 3. 两个指定官网核实

### 3.1 `https://supply.family/`
| 请求目标 | 结果 | 证据 |
| --- | --- | --- |
| `https://supply.family/`（curl 跟随跳转，UA 模拟常规桌面浏览器） | **HTTP 403**，响应头 `cf-mitigated: challenge`，HTML `<title>Just a moment...</title>` | `[不可达]` Cloudflare 人机挑战 |
| `https://supply.family/`（WebFetch 隐藏窗口渲染） | **Failed to fetch: 403 Forbidden** | `[不可达]` 同样被拦截 |
| `https://supply.family/sitemap.xml` | **HTTP 403** Cloudflare challenge（HTML ~5 KB，`Just a moment...`） | `[不可达]` |
| `https://supply.family/wp-json/wc/store/v1/products`（公开只读商店 API，请求前 6 条分页参数） | **HTTP 403** Cloudflare challenge | `[不可达]` |
| `https://supply.family/robots.txt` | **HTTP 200**，637 B 纯文本 | `[实读-网页]` |

- **从 `robots.txt` 能确证的事实**（`[实读-网页]`）：
  - 基于 **WordPress + WooCommerce**（规则含 `Disallow: /wp-content/uploads/wc-logs/`、`woocommerce_transient_files/`、`woocommerce_uploads/`、`/wp-admin/`、`Allow: /wp-admin/admin-ajax.php`、`/*?add-to-cart=`）。
  - 存在商品筛选、排序与搜索参数（`Disallow: /*?filter`、`/*?*orderby=`、`/*?s=`、`/search/`）。
  - 声明了两行 Sitemap：`https://supply.family/sitemap.xml`（本次请求被 403）与 `https://supply.family/ui/sitemap.xml`（**仅在 robots.txt 读到该声明，本次未再请求它，不断言其可达性**）。
- **未核实（明确不编造）**：首页视觉风格、首屏构图、具体商品分类名称与数量、单个商品页光影/详情、价格区间、交互细节均**未读到**。任何关于 supply.family 站内视觉的记忆或推测都不写入本文。
- 可确认的上层信息：结合 `robots.txt` 的 WooCommerce 证据与官方 X 帖 `2057839005170024816` 的「多创作者新品周精选」（Bendito Mockup、Furioso Mockups、Mockup Lab、Sedshop.co），可确认它是**多创作者聚合的样机电商站，带筛选/排序与周更上新策展**；更细的视觉结论需主控在合法通过验证的人工浏览器会话中另行核对（本席位遵守不操作用户浏览器约束）。

### 3.2 `https://www.recraft.ai/home`（及可公开核实的官方替代页）
- **指定 URL 状态**（`[不可达/需登录]`）：
  - `curl` 不跟随跳转请求 `/home` → **HTTP 307**，`location` 指向站内 `/auth/login` 路径。
  - 跟随跳转后落到 `id.recraft.ai` 的 Keycloak 登录页（WebFetch 同样拿到登录页）：标题 `Sign in to Recraft`，正文 `Welcome to Recraft Studio — Sign in or create your account`，提供 Email、Google、Discord、Apple、Single Sign-On。
  - 按约束**未登录、未尝试绕过**，因此 Recraft Studio 内部工作台 `/home` 的实际布局、面板、按钮位置均**未直接核实**。
- **公开可核实替代证据**（`[实读-网页]`，均 HTTP 200，无登录）：
  - `https://www.recraft.ai/` 官网首页（199 KB HTML）：主标语 `Tastefully crafted AI image models`，强调 `Exceptional prompt understanding`、`Built-in aesthetic mastery — Art direction baked into every scene`、`Consistent styles without training`（拖入参考图即可形成可复用风格）；产品矩阵列出 `Mockup Generator`（链接 `/mockup-generator`）、AI Image Generator、Background Remover、Image Upscaler 等。
  - `https://www.recraft.ai/mockup-generator` 官方样机生成器功能页（397 KB HTML，正文完整提取）：
    - Meta 描述：`Free AI mockup generator. Create custom t-shirt, poster, and product mockups online in seconds — upload your design or generate one with Recraft and try it on any surface.`
    - 核心定位：`Upload your design or generate one with AI, then try it on t-shirts, posters, book covers, headwear, and more — all on the same canvas.`（**同一画布**放置多个品类）
    - 流程文案：小标题写 `Four steps from blank canvas to ready-to-ship mockup`，实际 DOM 列出 3 个编号步骤（如实记录原文不一致）：
      1. `Open the mockup tool`：在侧面板点 `Mockup`，在 Mockup 面板里 **`choose from a template, upload your own or generate one`**（模板三来源：库内模板 / 上传自有 / 生成）。
      2. `Add your design`：用 AI image generator 生成或上传 artwork，并配合 `background remover` 抠出干净轮廓。
      3. `Place and export`：**`Drag your design onto the mockup, reposition until it fits. Export the result in any format and DPI.`**
    - 导出与印刷表述：正文写 `Export at 300 DPI and CMYK for print, or PNG for web`、`Export in high resolution, ready to ship`，并提到 `300 DPI and CMYK` 面向专业卖家（注意这是 Recraft 官方文案宣称；Vitrine 未实现 CMYK 前**不要照搬该词**）。
    - 显式品类词：`t-shirts, mugs, packaging, posters, devices`、`apparel, posters, book covers, headwear, packaging, devices`；页面底部主打卡片列出 `T-shirts`、`Posters`、`Book covers`、`Headwear`。
    - 页面还内嵌了示例提示词文本（属社区灵感流，非工具功能参数），如 `Close-up of a glass water pitcher, front-facing, high clarity reflections, clean studio setup`、`Wide shot of a person cooking at a modern kitchen island... soft daylight from window` 等——可看出其官方示例文案偏好明确写**景别（Close-up / Wide shot）、机位（front-facing）、光线（clean studio setup / soft daylight from window）**。
- 可落地经验（对 Vitrine）：
  1. **Mockup 面板「三入口」收敛**：Recraft 把 `模板 / 上传 / 生成` 放进侧栏同一个 `Mockup` 面板。Vitrine 无云端生成也不必加 AI，落地为**侧栏 `Mockups` 页保持模型模板选择，背景/场景允许「上传自定义背景图」**——正好对应已有 `BackdropState.mode = 'image'` 与 `imageAssetId`。
  2. **拖拽贴合 + 微调 + 重置**：`Drag ... reposition until it fits` 配合 Thumb 的 `Reset Size & Position`（见 4.7），说明贴图交互的核心闭环是「放上去 → 微调位置/缩放 → 一键恢复默认贴合」。Vitrine 媒体槽（`MediaSlotCard` / placement）建议提供明确的适配方式（填充/适应）与「重置贴合」按钮，拖动/滑杆过程实时反馈。
  3. **同画布多模型并置 + 组合取景**：`all on the same canvas`（T 恤、杯子、包装、海报、设备同屏）正是 Vitrine 3D 场景相比纯 2D 套样机工具的优势；应保证多选/场景组调用 `frameForGroup(objects, camera, aspect)` 后构图不裁切、不重叠遮挡主体。
  4. **风格复用（`Consistent styles without training`）**：用户换模型时最痛的是光影背景重来。Vitrine 可把当前 `EnvironmentState + BackdropState + StageState + PostState` 存成「场景风格预设」一键套到新模型上（纯本地组合现有字段即可实现概念）。
  5. **导出参数写实透明**：借鉴 `any format and DPI / Output Resolution` 的透明表达，导出弹窗明确格式（PNG/JPG/WebP 等实际支持的格式）、像素宽高与缩放倍率；未实现 CMYK/DPI 元数据写入前不在文案宣称。

---

## 4. 用户截图中 11 个网站的逐站独立核实

> 截图英文清单本身来自 `soltwagner` 推文（见 2.3）。下表「线上状态与品类/交互」均为本次对各域名首页（及部分公开子页）的直接请求结果，不是照抄截图标签。

### 4.0 状态总表

| # | 截图标注（原意） | 本次实测 URL | HTTP/状态 | 真实性质判定 | 证据等级 |
| --- | --- | --- | --- | --- | --- |
| 1 | `Icoon.co` → 3D icons, mockups | `https://icoon.co/` | 200 | 3D 图标/AI 插画资产库，含 Mockup 筛选与独立样机资产页；「Mockup Generator」菜单外链跳转 | `[实读-网页]` |
| 2 | `Mocku.co` → AI Mockup creator | `https://mocku.co/` | 200 | 在线样机生成器（设备/书/杂志/服装/包装），带庞大 `Style References` 风格参考库 | `[实读-网页]` |
| 3 | `Mockuply.pro` → Mockups | `https://mockuply.pro/` | 200（仅 995 B 停放页） | **已失效：域名出售停放页**（`This domain may be for sale`） | `[实读-网页]` |
| 4 | `Minimalmockups.com` → Mockups | `https://minimalmockups.com/` | 200 | 极简免费设备样机库（17 个），浏览器上传贴图、调裁剪、下全尺寸 JPG/WebP | `[实读-网页]` |
| 5 | `Akoyamockups.com` → Mockups | `https://akoyamockups.com/` | curl 200 验证页；`products.json` 403 | **正文不可读**：反爬连接验证墙；仅能确认为 Shopify 店铺 | `[部分不可读]` |
| 6 | `Raytracing.io` → Generate Mockups | `https://raytracing.io/` | 多次跨域跳转后 200 | **已失效且跳转异常**：最终落地 `expatriate.travel` 无关路径，标题为 `EDATOTO` 赌博内容 | `[实读-网页]`（不建议访问） |
| 7 | `Thumb.craftwork.design` → Generate Mockups | `https://thumb.craftwork.design/` | 200 | Craftwork 出品的浏览器端免费样机生成器（截图框体/阴影/背景/导出） | `[实读-网页]` |
| 8 | `Wannathis.one` → Mockups, design assets | `https://wannathis.one/` | 200 | 精品样机商城 + 在线编辑器 + 动效模板/3D 插画；带详细上新日志与具名场景系列 | `[实读-网页]` |
| 9 | `Need3d.ru` → Mockups and more | `https://need3d.ru/` | 200 | **品类纠偏**：俄语免费 3D 插画 / PNG 对象库，非样机生成工具 | `[实读-网页]` |
| 10 | `Ls.graphics` → Mockups | `https://ls.graphics/` | 200 | 大型样机平台：Static Mockups / Live Mockups / 3d Studio 三线并行，海量分类计数 | `[实读-网页]` |
| 11 | `Mockups.digital` → Mockups | `https://mockups.digital/` | 200 | 免费+付费 PSD 样机精选策展站（策展文案自称 `only mockup curation`），带品类胶囊筛选 | `[实读-网页]` |

### 4.1 `icoon.co`（Icoon）— `[实读-网页]`
- Title：`Icoon - 3D Icon library`；H1：`3D icons, Illustrations & Creative Design Assets`。
- 内容：AI 生成的 3D 图标、插画与图片资产（meta 写面向 website/app/landing page/print），宣称 `1500+` 资产、一次性 `$29`（划线 `$59`），页面有 `50% off with code` 促销条。
- 导航与筛选：顶部 `Mockup Generator`、`Collections`、`Freebies`；筛选标签 `All / Mockup / Icon / Character / Typeface / Animal / Game / Illustration / Shape / Building`。
- 样机证据：HTML 内存在 `./asset/apple-iphone-pro-mockup-01` 至 `-08`、`apple-studio-display-mockup-01` 至 `-08` 等样机资产路径；但顶部「Mockup Generator」链接指向外部短链跳转 `https://supahero.link/mocku`（本次未跟随该外链），说明其「生成器」入口与自有资产库并不完全是一体。
- 落地建议：品类筛选胶囊（`All / Mockup / Icon ...`）简洁直观；对 Vitrine 的价值在「**资产库与生成器入口区分清楚**」——侧栏模型卡片不要写着「在线生成」却跳到外部推广链接；其 3D 图标/角色分类说明 `set`（场景道具）之外若未来扩展 3D 装饰小物件也有空间，但非本轮优先级。

### 4.2 `mocku.co`（Mocku）— `[实读-网页]`（重点参考）
- Title：`Mocku - Mockup Generator | Device, Book, Magazine, Apparel & Packaging Mockups`；H1：`Mocku — Mockup Generator`。
- 首页结构：主 CTA `Create Mockup`，下方是**样机缩略卡瀑布/网格**，每张卡下直接标注品类小标签（DOM 实见 `devices`、`apparels`、`packaging`、`print`、`outdoor`），再往下是大区块 **`Style References`**（风格参考库）。
- 首页实见样机名（节选，证明品类广度）：`iMac`、`MacBook Pro`、`Label Sheet`（标签贴纸）、`Windbreaker`（风衣）、`Pizza Box`（披萨盒）、`Supplement Bottle`（保健品瓶）、`Trucker Baseball Cap`、`Cosmetic Toiletry Bag`、`Letterhead`、`Backpack`、`ID Card with Lanyard`（工牌挂绳）、`Folding Sign Board`（折叠立牌）、**`Coffee Bean Bag`（咖啡豆袋/自立咖啡袋）**、`Energy Drink Can`、`Adhesive Tape Roll`（胶带卷）、`Snack Bar Wrapper`（能量棒包装膜）、`Keychain`、`T-Shirt`、`Mug`、`Street Poster`、`Signboard`、`Wine Bottle` 等。
- **`Style References` 实读风格名（节选 30 个，原文照录）**：
  `Basalt Architectural Studio`、`Cool Gradient Luxury Studio`、`Bold Blue Studio`、`Premium Lifestyle Interior`、`Charcoal Stone`、`Frosted Glass Minimal`、`Pearl Iridescent Studio`、`Firelight Cinematic Night`、`Mossy Stone Organic`、`Urban Court Lifestyle`、`Neon Tokyo After Dark`、`Concrete`、`Industrial`、`Dreamy Cloud Studio`、`Coffee Shop`、`Minimal Dark`、`Golden Studio`、`Minimal White`、`Home Office`、`Water Reflection`、`High-End Editorial Minimal`、`High-Gloss Commercial Studio`、`Architectural Concrete Modernism`、`White Limestone & Sand`、`Soft Organic Lifestyle`、`Ultra-Clean Brand Studio`、`Warm Editorial Lifestyle`、`Dark Velvet Studio`、`Onyx Shadow Studio`。
- 落地建议：
  - **本轮 4 个新模型中 `pack-coffee-pouch` 有强品类佐证**（Mocku 把 `Coffee Bean Bag` 放在首屏可见区，与 supplement bottle、energy drink can 并列），说明「咖啡/饮品包装」是在线生成器的高频首屏品类。
  - **`Style References` 是本工具最值得借鉴的概念**：它的预设不是单一「背景色」，而是「材质/场景 + 光影调性」的命名包（如 `High-Gloss Commercial Studio` 暗示高光反射地面，`Concrete / Basalt` 暗示粗粝石材地台与冷光，`Golden Studio` 暗示暖金主光）。Vitrine 应把现有的 `EnvironmentState.preset` + `BackdropState` + `StageState.floor` 组合成**带氛围命名的场景预设**（见第 5 节预设表），而不是让用户逐个调 8 个滑杆。

### 4.3 `mockuply.pro` — `[实读-网页]`（失效警示）
- HTTP 200，但响应体仅 995 B：`<title>mockuply.pro</title>`，meta description 为 `Find information, resources and relevant links for mockuply.pro. This domain may be for sale.`，正文 `This domain may be for sale.`，脚本引用 `assets.abovedomains.com/javascript/forsale.min.js`。
- 结论：**域名已掉落/停放出售，不再是样机网站**。任何文档、README 或产品内「灵感链接」都不应再列 `mockuply.pro`。

### 4.4 `minimalmockups.com`（Minimal Mockups）— `[实读-网页]`
- Title：`Free Device Mockups — Minimal Mockups`；H1：`Mockups (17)`；主标语：`Free device mockups. Edit online or download the file.`
- Meta description：`Create free device mockups in your browser. Upload your design, adjust the crop, and download a full-resolution JPG or WebP. No Photoshop needed.`
- 分类侧栏（带真实数量括号）：`Collection (17)`、`iPhone (10)`、`iPad (1)`、`MacBook (4)`，另有 `Display`、`HomeView`（文本序列未显示这两项括号数，不编造）。
- 具体型号命名非常具象：`iPhone Duo 01–04`、`iPhone 18 Pro 01–06`、`MacBook Pro XDR Mockup 01–04`、`MacBook Pro 14 ProLED XDR`、`Studio Display XDR 02`、`iPad Pro 01`、`Apple HomeView 01`；页脚有作者署名 `Jehlani Luciano` 与 `License`。
- 落地建议：
  - **「裁剪（crop）」是贴图前关键一步**：与 Recraft 的 reposition 相互印证。Vitrine 媒体槽在换不同宽高比作品时，提供 `fit / fill` 加偏移微调就能覆盖大多数 crop 诉求，无需复杂裁剪器。
  - **小库高精选 + 数量括号**比大库更清爽：17 个模型也能自洽（对应本仓库「减法 UI」方向）；反观 LS.Graphics 出现 `Longscroll Mockups 0`（见 4.6），**Vitrine 侧栏应隐藏或置灰 0 模型的分类，不要显示 `(0)` 或加载后空空如也**。

### 4.5 `akoyamockups.com` — `[部分不可读]`
- curl 请求首页（桌面 UA，15s 内返回）得到标题 `Verifying your connection...`、H1 `Your connection needs to be verified before you can proceed` 的 JS 验证页（非 Cloudflare 标准页，带自定义 JS 跳转/外链拦截脚本）。
- 公开 Shopify 端点 `/products.json?limit=6` 返回 **HTTP 403**（非 JSON）。
- WebFetch 渲染请求返回内容里含 `Shopify.designMode`、`shopify-exit-interstitial` 与 Shopify 主题 CSS 变量（`--color-breadcrumbs-active` 等）及 GDPR cookie 横幅脚本，但正文商品区是脚本/动态片段，提取文本里没有可确认的商品标题或分类链接。
- 结论：**仅确认它是基于 Shopify 的站点，且存在反爬/人机验证**；具体样机品类、价格、画面构图、光影均**未核实**，不做猜测，也未绕过验证。

### 4.6 `ls.graphics`（LS Graphics）— `[实读-网页]`（另被 `basit_designs` 与 `theJeremyMura` 同时推荐）
- Title：`Highest quality mockups for graphic and UI designers`；H1：`We're pretty good at making great mockups Give them a try!`
- 产品结构三条线（H2 重复出现的三大板块）：**`Static Mockups`（静态 PSD/Figma 样机）、`Live Mockups`（在线编辑器样机，链接 `/live-mockup-editor`）、`3d Studio`**；另有 `Animated Mockups`（`/animated-mockups`）与「All our mockups in Figma」「Mockups in your AI chat」（导航带 `MCP beta` 标记）。
- 导航入口：`Catalog`、`Platform`、`Free Mockups`、`Open Editor`（`new` 标）、`MCP`（`beta` 标）、`Search`、`Login`、订阅 CTA `Get all for $9 /mo`。
- 分类侧栏实读数量（证明规模与标签粒度）：
  - `Devices Mockups`：`All 2827`、`iPhone Mockup 1015`、`MacBook Mockups 391`、`Apple Watch Mockups 103`、`iPad Mockups 252`、`Laptop Mockups 519`、`Android Mockups 690`、`iMac Mockups 68`、`Phone Mockups 1525`、`3D Mockups 509`、`Longscroll Mockups 0`、`Clay Mockups 654`、`Animated Mockups 570`。
  - `Branding` 区：`Branding Mockups 1646`、`T-Shirt Mockups 43`、`Packaging Mockups 316`、`Billboard Mockup 144`（后续 Business Card 等也有列出）。
- 落地建议：
  - **「风格/工艺标签」与「设备品类」交叉筛选**：`3D Mockups`、`Clay Mockups`（白模/陶土质感）、`Animated Mockups` 是与设备型号正交的维度——Vitrine 的 `StageState.floor = 'clay'` / 陶土白棚 `clay-white` 环境天然能做「陶土白模模式」切换，可作为场景风格一键开关，而不必建一套重复的 clay 模型。
  - **负向教训**：`Longscroll Mockups 0` 直接暴露空分类；以及侧栏过长（All / iPhone / Phone / Apple 等多标签数量重叠交叉）对轻量工具太重。Vitrine 保持单层简洁分类（沿用现有 5 类 `device / print / packaging / apparel / set`）+ 顶部紧凑搜索/筛选即可，不做臃肿多层树。

### 4.7 `thumb.craftwork.design`（Thumb by Craftwork）— `[实读-网页]`（交互控件最完整的参考）
- Title：`Thumb - Free Online Mockup Generator`；H1：`Thumb free online mockup generator`；meta：`Upload a design, adjust the scene, and export an image for your portfolio or product presentation.`
- 注意：它虽叫 mockup generator，但从控件（Layouts / Images / Shadow / Style / Size & Position）看，核心场景更偏**应用截图/网页画面的外框、背景与投影排版**（截图卡片式样机），不是 3D 实物印刷样机；借鉴时只取交互与导出结构，**不要把 Vitrine 的 3D PBR 贴图降级成 DOM 图片叠层**（这也与仓库 `docs/COMPETITIVE-RESEARCH.md` 的既有结论一致）。
- 首屏提示（负向 UX 案例）：`The application does not support screen sizes below 1200px.` —— 直接在页面上声明不支持 1200px 以下屏宽。**Vitrine 窄窗口应改为收起/抽屉化右栏，不要整屏拒绝使用**。
- 静态 SSR DOM 中实读到的完整控件分组（未点击展开，仅按文本如实记录）：
  - **`Layouts`**：`Adaptive layout`、`One screen`（自适应布局 vs 单屏一图）
  - **`Images` → `Background`**：`Color`（默认色值 `#EFEFEF`）、不透明度 `100%`、`Image`（背景图）
  - **`Shadow`**：模式三选一 **`None` / `Hug` / `Adaptive`**，颜色 `#000000`，相关数值 `10%`、`Position`、`7`、`Opacity`、`40`（具体哪个数值对应模糊/扩散未点击验证，不断言单位）
  - **`Style`（外框样式）**：`Default`、`Glass Light`、`Glass Dark`、`Outline`、`Border`、`Retro`、`Card`、`Stack`、`Stack 2`、`Sharp`、`Curved`、`Round`
  - **`Size & Position`**：`Size`（`100`）、`Position X`（`0`）、`Position Y`（`0`）、**`Reset Size & Position`**
  - **`Download` 导出区**：格式 `png`、`1x`（倍率）、`Image format`、`Image quality`、`Output Resolution`（实时显示 `1920x1440`）
- 落地建议：
  1. **`Shadow` 三模式 `None / Hug / Adaptive` 非常好懂**：映射到 Vitrine `StageState`（`FloorMode` 已有 `'none' | 'shadow' | 'reflective' | 'clay'`，加 `shadowOpacity`、`shadowBlur`）可做成紧凑三档阴影预设：「无投影（none）/ 贴地接触影（shadow + 小 blur、适中 opacity）/ 柔和棚影（shadow + 大 blur、低 opacity）」，用分段按钮替代一排滑杆（契合席位 8 的 `SceneTab` 精简方向）。
  2. **Size/Position 组末尾放 `Reset Size & Position`**：变换/贴图微调区右下角放一个低强调重置文字按钮，比藏在菜单里直观（对应 `TransformSection` / 媒体槽位置）。
  3. **导出区固定一行「实时像素尺寸」**：`1x/2x` 倍率或自定义尺寸改变时，旁边静态文本直接显示 `Output Resolution`（如 `1920×1440`），不跳动（定宽数字 `tabular-nums`），减少导出不确定性。

### 4.8 `wannathis.one`（Wannathis）— `[实读-网页]`
- Title：`Wannathis: Premium Mockups for Designers and Studios`；meta：`...with Figma and PSD files, an online mockup editor and free mockups.`（商城文件 + 在线编辑器双形态）。
- 顶部导航：`Mockup catalog`、`Free mockups`、`iPhone mockups`、`Macbook mockups`、`Device mockups`、`Branding mockups`、`Billboard mockups`、`Online Tools`、`Motion templates`、`Illustrations`、`Sign in / Sign up`、`Blog`、`License`。
- 首页结构：`Top categories`（iPhone / Branding / Billboard Mockups）→ `New releases` → `Device mockups` → `Online Tools`。
- **`New releases` 上新日志（带真实日期，实读摘录）**：
  - `Dec 19` `Van and Truck Wrap Mockups`（货车/面包车涂装）
  - `Dec 18` 文章 `Graphic design trends 2027`
  - `Dec 8` `People Holding iPhone 18 Pro Mockups`（手持人物场景）
  - `Dec 2` `Retro Cassette Tape Mockups`（复古磁带）
  - `Nov 26` `GTA 6 Mockups`（热点借势）
  - `Nov 18` `Matcha Branding Mockups`（**抹茶品牌套系**）
  - `Nov 7` `Christmas Branding Mockups`
  - `Nov 1` `Studio Apple HomeView Mockups`
  - `Oct 21` `Monochrome iPhone 18 Mockups`（单色影棚）
  - `Oct 10` `Halloween mockups`
  - 其他可见：`Takeaway Paper Bag Mockups`（**外带纸袋**）、`Interior Billboard Mockups`（室内广告牌）、`Retro Computer Mockups`、`Giant iPhone Mockups with People`、`OFF DUTY MacBook Mockups`、`Wide Angle iPhone Mockups in Hands`、`Inflatable iPhone Mockups`（充气装置感）。
- 从链接还核到具体单品 slug：`/mockups/billboard-mockup-with-minimal-architecture`（极简建筑中的广告牌）、`/mockups/dark-conference-hall-mockup`（暗调会议厅）、`/mockups/iphone-mockup-wooden-stand`（木质支架 iPhone）。
- 落地建议：
  - **样机命名公式 = `场景/动作 + 道具材质 + 品类`**（如 `Wide Angle ... in Hands`、`Minimal Architecture` 广告牌、`Monochrome` iPhone、`Wooden Stand`）：用户一眼知道画面气质。Vitrine 新增模型 label 也可带场景气质副标（如「三联海报 · 画廊墙面」），配合 1 个默认场景预设即可。
  - **饮品品牌套系是明确趋势**：`Matcha Branding`、`Takeaway Paper Bag` 与 Mocku 的 `Coffee Bean Bag` 互证——本轮 `pack-coffee-pouch`（咖啡袋）+ `pack-paper-cup`（纸杯）正好组成「咖啡/抹茶外带品牌套系」，未来可与现有手提袋模型组成一键套装场景。

### 4.9 `need3d.ru`（Need3D）— `[实读-网页]`（品类纠偏）
- Title：`Need3D - библиотека 3D-иллюстраций`；H1：`Библиотека бесплатных 3D-объектов для ваших проектов`（免费 3D 对象库）。
- 它是**透明底 PNG 格式的 3D 插画/立体图标素材库**，不是 mockup 样机工具（截图把它归入 Mockups 属于原推主的宽泛归类）。
- 合集与数量（俄文原意）：`Абстракция`（抽象，70 个）、`Девайс`（设备，7 个）、`Иконки №1`（图标，26 个）、`Блокчейн`（区块链，33 个）、`Стекло и Сталь`（玻璃与钢铁材质，78 个）、`Tinky Vinky`（66 个）。
- 页面说明：PNG 大图、个人与商业使用免费（`бесплатные для личного и коммерческого использования`）、同一插画提供多种配色（`Мы сделали иллюстрации разных цветов`）以便挑选；用途为网站、App、社媒、演示文稿配图。
- 落地建议：
  - **「同造型多配色预设」**：Vitrine 模型的 `ParamSpec` 已有 `type: 'color'` 参数，可在模型参数顶部给 3–4 个配色小圆点快捷预设（一键改 color 参数，如经典原色/奶油白/炭黑/品牌橙），比重拨色盘快得多。
  - 严格遵守「不搬运第三方下载资源」：不抓取、不打包它的 PNG 素材。

### 4.10 `mockups.digital`（Mockups Digital）— `[实读-网页]`
- Title：`Mockups Digital – Curated Free & Premium Mockups for Designers`；meta：`A hand-picked library of free and premium PSD mockups ... Curated from independent creators and updated weekly.`
- 定位：人工精选（curated）第三方 PSD 样机的**聚合导航/策展站**，每周更新，带 `Join free`、newsletter 与 `sponsor`（赞助标）内容。
- 筛选栏（紧凑胶囊标签）：`(All) | Apparel | Device | Frame | Outdoor | Packing | Stationery | Vehicle` + `Search & filter mockup` 搜索框 + `Filter` 按钮，旁边强调 `updated weekly`。
- 首页实见卡片名（体现它的场景审美）：`Rounded corner business card`、`Hand Holding Luxury Business Card on Silver Tray`（银托盘上手拿名片）、`Stacked Cassette Case`、`Mailer Box Cardboard`、`Two Paper Bags`、`Mug Standing on Marble Support`（大理石底座上的马克杯）、`Flat lay canvas tote bag`、`Laying on Wood Desk MacBook Pro`、`Interior Billboard on a Concrete Wall`（水泥墙上的室内广告牌）、`Matcha Cup`（**抹茶杯**）、`Luxury Metallic Paper...`。
- 注意的小瑕疵（不照搬）：筛选项把 Packaging 写成了 `Packing`；SSR HTML 里同一 H1 `only mockup curation...` 重复了 3 次（响应式断点各渲染一份）。Vitrine 实现响应式时**不要渲染 3 份重复 DOM 标题**（屏幕阅读器与可访问性不友好）。
- 落地建议：
  - **材质/底座道具词高频出现**：`Marble Support`（大理石托）、`Concrete Wall`（水泥墙）、`Wood Desk`（木桌）、`Silver Tray`（银托盘）——印证好样机很大程度靠「承托材质与墙面」衬托。Vitrine 的 `set` 类道具（展台/石阶/画廊墙）与 `StageState.floorColor` / `concrete-loft` 环境可以直接组合出类似质感，而不用下载 PSD。
  - 胶囊筛选维度（Apparel / Device / Frame / Outdoor / Packaging / Stationery / Vehicle）简洁直观；其中 **Outdoor（户外大牌/灯箱/站亭）** 在多个站都是独立大类（Mockup Lab 更是第一大类），值得 Vitrine 后续补齐。

---

## 5. Mockup Lab 官方站补充实证（由 X 引用链发现并完整读取）

因为 `xpg0970` 与 `supply_family` 两条 X 都指向 Mockup Lab（`@mockup_lab` / `mockuplab.shop`），且该站无登录墙、curl 直接可读，补充其实读数据作为高可信样机行业基准。

### 5.1 全库分类与筛选（`https://mockuplab.shop/mockups`，HTTP 200）
- 标题：`Photoshop mockups` / `Complete Photoshop mockups library`；`All` 总数 **`302`**。
- 8 个分类 URL 与筛选胶囊实读数量（按 DOM 文本顺序：`Apparel & Bags 45 | Digital Screens 70 | Out of Home 113 | Posters 25 | Print 32 | Signage 28 | Tech 53 | Vehicles 13`）：
  - 对应路径：`/mockups/apparel`、`/mockups/digital-screens`、`/mockups/out-of-home`、`/mockups/posters`、`/mockups/print`、`/mockups/signage`、`/mockups/tech`、`/mockups/vehicles`。
  - 注：8 个数字相加（379）大于 `All 302`，说明标签/分类存在交叉归属（或计数口径不同），本文不强行求和解释，只如实列出页面显示值。
- 工具栏控件：`Search` 搜索、`Sort by`（`Popularity` / `Latest`）、分页 `Previous | 1 | 2 | ... | 11 | Next`。
- 高频单品系列名（实读列表）：`Conference Stage 08ML`（**会议舞台 LED 屏**）、`Screen 38ML`、`iPhone 10ML`、`Signage 03ML`、`Tote Bag 05ML`、`Badge 05ML`、`Shirt 09ML`、`Conference Stage 07ML`、`Bus Stop 01ML`（**公交站亭广告**）、`Conference Stage 02ML`、`Storefront 05ML`（**店铺橱窗**）、`Truck 02ML`（**卡车车身涂装**）、`Billboard 10ML`。
- 命名规律：`{品类词} {编号}{系列缩写} Mockup`（`ML` = Mockup Lab 系列代号），编号 2 位数字。

### 5.2 商品详情页结构（`Screen 41ML Mockup`，HTTP 200）
- 信息层级：面包屑 `Mockups / Digital Screens / Screen 41ML Mockup` → 大标题 → **尺寸大字 `5120 × 3584 px`** → 三档授权卡片 + 订阅对比 → 主 CTA → 全库会员引导 → `Related mockups`（同系列相邻编号 Screen 45–52ML）→ **`Complete the presentation`（补全这套展示：Billboard 68ML、Storefront 02ML、Poster 10ML、Signage 10ML、Billboard 69ML、Storefront 05ML、Poster 11ML、Signage 07ML）** → `Tags` 标签云。
- 授权分层（仅作商业信息记录，本次未购买未下载）：`Freelancer (1-2 person design team) $16`、`Studio (3-6 person design team) $32`、`Commercial (7+ person design team) $80`；或 `Full Access $129` 获 `302+ mockups`（对应原推 `can get for 60cents` 的限时促销话术，原价 $16 是页面当前标价）。
- Tags 实例：`screen mockup`、`digital screens`、`tech`、`interface presentation`、`digital campaign`、`ui showcase`、`photoshop template`、`editable psd`、`brand presentation`、`portfolio showcase`、`campaign visual`、`art direction`。
- 落地建议：
  1. **「Complete the presentation」跨品类搭配逻辑**：买一个户外屏的人还需要 Billboard、Storefront、Poster、Signage——展示的不是孤立物体，而是**同一 campaign（ campaign visual / art direction ）的多触点**。Vitrine 完全可以在本地做「**搭配场景一键生成**」：例如在 `print-poster-triptych` 或灯箱模型详情/快捷栏提供「搭配画廊墙展台」「搭配手提袋与纸杯」的场景组合（本质是往当前场景按偏移添加已有模型并调用 `frameForGroup` 取景，注意第 8/主控要求的「切换不叠加、手动控制」——做成显式按钮「生成搭配场景」而不是自动偷偷加模型）。
  2. **尺寸/画幅信息前置**：Mockup Lab 把 `5120 × 3584 px` 放在价格之前当核心卖点。对应到 Vitrine，在模型卡片 tooltip 或检查器里显示当前贴图槽推荐像素/宽高比（如灯箱 `16:9` 或 `3:2` 自定义比例提示），能帮设计师提前备好合适比例的画稿，减少贴图拉伸。

---

## 6. 不可达 / 未核实事项总清单（汇总备查）

| 来源 | 本次尝试（均限时、串行或有限并发） | 结果与原因 | 未核实到的内容 |
| --- | --- | --- | --- |
| 小红书 `6aeaac8d000000001a032310`（花叔） | 公开 URL `https://www.xiaohongshu.com/explore/6aeaac8d000000001a032310` 与 `https://www.xiaohongshu.com/discovery/item/6aeaac8d000000001a032310` 各请求 1 次（curl 带常规桌面 UA，≤15s） | 均 HTTP 200，但返回页 `<title>小红书 - 你访问的页面不见了</title>`（约 99 KB 空壳 HTML，含登录相关文案，无 og:title / og:description 正文）。未登录、未读 cookie/密钥、未再用主控此前已超时的 XHS CLI 长重试 | 帖子标题、正文、配图、花叔推荐的样机/工具清单、画面构图与光影**全部未核实**。本文件不写任何关于该帖内容的猜测 |
| `https://supply.family/` 站内 | `/`、`/sitemap.xml`、公开 WC Store API 各 1–2 次 curl + 1 次 WebFetch | 全部 **HTTP 403 Cloudflare challenge**（`cf-mitigated: challenge`）；仅 `robots.txt` 200 | 首页布局与配色、商品分类树、详情页图片/价格/光影示例 |
| `https://www.recraft.ai/home` | curl 不跟随（307）与跟随（至 Keycloak）、WebFetch | 307 跳 `/auth/login` → `id.recraft.ai`「Sign in to Recraft」登录页 | Recraft Studio 工作台内部界面与交互（已用官方公开首页和 `/mockup-generator` 替代取证） |
| `https://akoyamockups.com/` | curl 首页、`/products.json`、WebFetch 各 1 次 | 首页为 `Verifying your connection...` 验证页；`products.json` 403；WebFetch 仅拿到 Shopify head/GDPR 脚本与 CSS 变量 | 实际商品列表、分类名称、场景图与定价 |
| 6 条 X 的原生图片/视频 | 未直接请求 X 媒体文件；仅解析了 `t.co` 跳转目标 | 配图短链 `pic.twitter.com/...` 只指向 X 照片路由（需 JS/登录），`Wasim` 的视频链接指向 `/video/1`；未绕过 | Basit 工具合集图、Wasim 15 站清单视频、Solt 配图、xpg0970 原推图（已用官方商品公开预览交叉佐证）、Jeremy 配图、Supply Family 本周精选拼图 |
| 6 条 X 的 oEmbed 截断尾部 | 仅官方公开 oEmbed（每条 1 次串行请求） | `basit` 第 5 项后、`Wasim` 15 站中第 2 项后、`solt` 第 5 个链接后、`xpg0970` 提示词 `[构图]` 后半及可能的 `[光影]/[材质]` 段、`Jeremy` 末尾引导语之后 | 各推被 `…` 省略的完整文字（`solt` 第 6–11 站由用户截图补足可见，其余未编造补齐） |
| Jeremy 推文中部分站点 | 只核实推文正文提及的名称 | `Shots`、`Artboard Studio`、`Liquid Mockups` 本次未抓取其网站 | 这 3 家的具体官网界面细节（不凭名称猜测 URL 或功能） |
| Mocku 的 `Style References` 点开效果、Thumb 的按钮点击行为 | 仅静态读取 HTTP 200 HTML 中的文本与控件标签 | 未在浏览器里逐一点击筛选或上传图片（无宿主、不操作用户浏览器） | 点击后的过渡动效、具体某个数值单位、在线编辑器内部界面 |

---

## 7. 面向 Vitrine 的可落地建议（按席位归属整理，供主控分派）

> 原则：**只借鉴构图、光影、交互模式与品类命名，不搬运任何第三方 PSD/PNG/贴图资源，不虚标未实现的能力。** 下文字段名均已在仓库源码核实存在；归属席位编号对应 `.crew-vitrine-studio.md`。

### 7.1 灯箱与影棚（席位 6 `print-lightbox`、席位 3 `StageRig`/`hdriPresets.ts`、席位 4 `framing.ts`）

1. **灯箱自发光与画面默认示例（席位 6 + 主控默认贴图）**
   - 证据：Mockup Lab `Screen 41ML` 官方预览图 `[实读-图示]` 与 `xpg0970` 提示词 `[实读-oEmbed]`。
   - 做法：灯箱屏幕面材质用贴图驱动自发光（`emissiveMap` / 自发光色，`emissiveIntensity` 建议起点 **1.2–2.2**，让暗场里屏幕真正发光并触发轻微 Bloom，而不是灰白板）。默认示例贴图做「平滑冷暖/柔粉渐变 + 深灰双尺度排版」：左下或下方放小号两行品牌字（logo 名 + 副标），中部/底部放大号无衬线标题，留足负空间，**不要把示例贴图塞满密集正文**。

2. **灯箱取景与画幅自适应（席位 4 `frameForModel` / `frameForGroup`）**
   - 证据：提示词原文「从转角正面拍摄的L形灯箱. 相机位于转角中轴线，略低于灯箱中心高度」+ 预览图竖缝竖直、透视收敛轻；同时提示词写 16:9 而官方 PSD 实为 5120×3584（1.43:1）。
   - 做法：
     - 若灯箱为单面立式：默认方位正对屏幕法线或偏转 12–18°（微侧显厚度），相机高度略低于屏面中心（微仰 2–4° 感），等效焦距 `focalLength` 建议 **38–50mm** 避免画面边缘拉伸。
     - 若后续支持 L 形转角形态/双屏组合：方位角取转角平分线方向，距离按真实 `aspect` 换算水平 FOV 后包围全部可见面（宽度方向留 8–12% 边距），**不在代码里硬编码 16:9**。
     - 默认完整入画优先；像参考图那样的「右缘大字出血」留给用户滚轮推进或「满幅特写」机位预设去主动选择。

3. **暗场发光影棚预设组合（席位 3，沿用现有 `studio-dark` 等 id，不新增外链 HDR）**
   - 证据：预览图环境极暗、屏幕为主光、水泥地有左暖右冷的模糊彩色倒影、顶部钢梁若隐若现；现有 `hdriPresets.ts` 中 `studio-dark` 的描述正是「背后强边缘光勾出轮廓，正面只留一丝补光，深色背景绝配」，`concrete-loft` 是「单侧钢窗冷光切割空间，水泥地与木色回弹一层暖意」。
   - 建议参数起点（**未实机渲染，需主控在宿主里目测微调**）：

     | 参数（源码字段） | 「暗厅灯箱 / 发光装置」建议起点 | 理由 |
     | --- | --- | --- |
     | `EnvironmentState.preset` | `'studio-dark'`（备选 `'concrete-loft'`） | `studio-dark` 给轮廓光与极低正面补光；`concrete-loft` 保留一点工业冷光与暖地面回弹 |
     | `EnvironmentState.intensity` | `0.25–0.45` | 压低环境反射底噪，让灯箱自发光成为主角 |
     | `BackdropState.mode` / `color` | `'color'` / `'#0d0e11'`（或 `'#121317'`） | 接近预览图的深黑工业背景，不用纯黑 `#000000` 以免死黑无层次 |
     | `BackdropState.vignette` / `grain` | `vignette: 0.2–0.35` / `grain: 0.04–0.08` | 轻微收拢四周视线，微弱颗粒模拟商业空间摄影质感 |
     | `StageState.floor` | `'reflective'` | 承接屏幕彩色倒影（预览图标志性特征） |
     | `StageState.reflectionStrength` / `reflectionRoughness` | `0.3–0.5` / `0.35–0.5` | 参考图是水泥地**模糊倒影**而非镜面反射，roughness 不宜过低 |
     | `StageState.shadowOpacity` / `shadowBlur` | `0.4` / `0.6` 左右 | 暗场里阴影与暗背景自然融合 |
     | `PostState.bloom` / `bloomThreshold` | `0.2–0.32` / `0.85–0.95` | 让高亮渐变屏泛柔光但不糊掉上面的深灰文字 |
     | `PostState.contrast` / `exposure` | `contrast: 1.08–1.15` / `exposure: 0` 附近微调 | 对应提示词「高对比度明暗」 |
     | `CameraState.dofEnabled` / `aperture` / `focalLength` | 可开 `dofEnabled: true`，但收小光圈（`aperture` 对应 f/4–f/5.6 感），`focalLength: 40` 左右，`focusDistance` 锁在屏面中心距离 | 参考图两块屏上的字都很锐利，只有地面倒影柔——**景深不能开到把产品字虚化** |

4. **明亮侧风格预设（同样来自 Mocku `Style References` + Thumb 背景色 + Grainient 渐变）**
   - 不改 `scene.ts` 任何类型，只用现有字段组合成一键场景预设（建议内置 6 个，克制且差异明显）：

     | 预设建议名 | 灵感依据（实读来源） | `EnvironmentState.preset` | `BackdropState` | `StageState.floor` | 适用模型 |
     | --- | --- | --- | --- | --- | --- |
     | 极简品牌白棚（Ultra-Clean Brand） | Mocku `Ultra-Clean Brand Studio` / `Minimal White`；Thumb 默认 `#EFEFEF` | `studio-soft` 或 `clay-white` | `color` `#EFEFEF` | `'shadow'`（低 opacity 柔影） | 全品类通用默认 |
     | 高光商业影棚（High-Gloss Studio） | Mocku `High-Gloss Commercial Studio` | `studio-soft` | `gradient` radial，浅灰 `#F3F3F1` → `#D8D7D2` | `'reflective'`（低 strength、中低 roughness） | 咖啡袋、纸杯、瓶罐包装 |
     | 工业水泥暗厅（Concrete Dark Hall） | Wannathis `dark-conference-hall` / `Concrete`；Mocku Lab `Screen 41ML` | `concrete-loft`（低强度）或 `studio-dark` | `color` `#141518` | `'reflective'`（粗糙反射） | 灯箱、广告牌、海报 |
     | 美术馆日光墙（Gallery Daylight） | `ls.graphics` 的极简画廊语境；现有预设描述 | `gallery-daylight` | `color` `#F5F3EE` | `'shadow'`（自然窗影） | 三联海报 `print-poster-triptych`、画框 |
     | 日落暖金渐变（Golden Editorial） | Mocku `Golden Studio`；Grainient 暖色渐变；`golden-hour` | `golden-hour` | `gradient` linear，`#F7C59F` → `#EF767A`（角 135°）+ `grain` 0.06 | `'clay'` 或 `'shadow'` | 品牌海报、咖啡茶饮包装 |
     | 冷蓝薄荷柔光（Cool Mint Studio） | Mocku `Cool Gradient Luxury Studio` / `Frosted Glass Minimal`；参考图右屏蓝青渐变 | `studio-soft` | `gradient` linear，`#A8E6CF` → `#4A90E2` 或 `#DBEAFE` → `#93C5FD` + `grain` 0.05 | `'shadow'` | 数码产品、杯身贴图 |

### 7.2 面板交互、媒体贴合与导出（供席位 5、8 与主控参考；本席位不改这些文件）

1. **阴影与背景的紧凑分段选择器**（来源：Thumb `Shadow: None / Hug / Adaptive` 与 `Background: Color #EFEFEF / Image`）
   - 场景面板的地面/投影优先用紧凑分段按钮「无 / 贴地影 / 柔光棚影 / 反射地面」，映射到 `StageState.floor` 与 `shadowBlur/shadowOpacity` 的预设组合，详细滑杆收在「高级」折叠区；背景保留 `颜色 / 渐变 / 图片 / 透明`（正好是现有 `BackdropMode` 四值），主色块旁直接显示 hex（Thumb 直接露出 `#EFEFEF`，透明直观）。
2. **贴图放置三件套：填充/适应切换 + 位置缩放微调 + 重置贴合**（来源：Recraft `Drag ... reposition until it fits` + Minimal Mockups `adjust the crop` + Thumb `Reset Size & Position`）
   - 媒体槽卡片内常驻显示缩略图与「重置贴合」小按钮，微调滑杆收在展开区；切换模型或换图时保持默认不拉伸。
3. **导出区实时尺寸回显与格式诚实**（来源：Thumb `Download: png / 1x / Image quality / Output Resolution 1920x1440`；Recraft 宣称 `300 DPI and CMYK`）
   - 导出区显示「格式 + 倍率/尺寸 + 实时像素宽高」（用等宽数字 `tabular-nums` 防跳动，与 Kubai 数字不抖动原则一致）。**只写实际支持的格式与分辨率**；未写入 CMYK 配置文件或未做物理 DPI 元数据前，文案不要写 `CMYK`。
4. **窄屏降级而非拦截、分类计数不为 0、文案统一叫「样机」**（来源：Thumb 的 `<1200px` 不支持提示、Minimal Mockups 的精确计数括号 vs LS.Graphics 的 `Longscroll 0`、Solt 截图机翻误译）
   - 窗口变窄时收起右侧 Inspector 或变抽屉，不弹整屏「不支持该宽度」。
   - 侧栏分类有真实模型才显示计数；单类模型少时不必强行显示 `(0)` 分类。
   - 全部 UI 文案把 mockup 统一称为**「样机」**（包装样机 / 灯箱样机 / 海报样机），纠正截图里「AI 模型生成器」「模型图」的机翻歧义（Vitrine 本身已有 3D model 概念，混用会严重歧义）。

### 7.3 品类与命名迭代优先级（供主控与席位 6 后续参考；本轮 4 个新模型范围不变）

- **本轮 4 个新模型的外部证据支持度**：
  - `print-lightbox`（灯箱）：强支持。Mockup Lab `Digital Screens`（标 70）与 `Signage`（标 28）都是大分类，`Screen 41ML` L 形发光装置在 X 上被专门逆向成提示词传播；LS.Graphics `Billboard Mockup` 标 144；Jeremy 强调 in-context 呈现。
  - `print-poster-triptych`（三联海报）：强支持。Recraft 公开页核心品类第 2 位就是 `Posters`；Mockup Lab `Posters` 标 25 且详情页「Complete the presentation」高频交叉推荐 Poster；三连带装裱/画廊墙组合天然符合 `in context` 与 `frameForGroup` 的价值。
  - `pack-coffee-pouch`（自立咖啡袋）：强支持。Mocku 首页直接展示 `Coffee Bean Bag`（`packaging` 标签）与 `Snack Bar Wrapper` 等软包装；Wannathis 上新 `Matcha Branding` 印证饮品品牌包装需求。
  - `pack-paper-cup`（外带纸杯）：强支持。Recraft 品类含 `mugs`、Mockups Digital 首页出现 `Matcha Cup`、Wannathis 有 `Takeaway Paper Bag` 外带系列，纸杯与咖啡袋可组成外带饮品套系。
- **后续品类空白候选（按外部频次排序，仅建议，不在本轮改）**：
  1. **OOH 户外广告场景子类**：Mockup Lab 标注数量最高的是 **`Out of Home`（113，高于 Digital Screens 70）**，代表单品为 `Billboard`（广告牌）、`Bus Stop 01ML`（公交站亭灯箱）、`Storefront 05ML`（店铺橱窗贴）、`Signage`（导视牌）、`Conference Stage`（会议舞台背景屏）。Vitrine `print` 类注释虽已写「广告牌」，但场景化 OOH（尤其**公交站亭灯箱 / 店铺橱窗**）仍是空白，且与现有灯箱材质可复用度高。
  2. **「Complete the presentation」本地搭配预设**：在侧栏或右键提供「生成搭配场景」显式动作（例如 灯箱/三联海报 + 展台 `set` 道具，或 咖啡袋 + 纸杯 + 手提袋），由主控在 `sceneStore` 统一调度并调用 `frameForGroup` 取景，避免多模型叠加乱放（契合第 6 条「保持切换不叠加」）。
  3. **模型配色快捷预设点**：参考 `need3d.ru`「同造型多颜色版本」做法，利用现有 `ParamSpec` 的 `color` 参数给包装类模型放 4 个常用色圆点（原色牛皮纸 / 哑光黑 / 奶白 / 品牌亮色），零新材质引擎成本。
  4. **命名规范**：内部 id 延续 kebab-case 前缀（`print-*`、`pack-*`），UI 显示名采用「**品类 · 场景气质/材质**」（借鉴 Wannathis `Minimal Architecture`、`Monochrome`、`Wooden Stand` 与 Mocku `Style References`），让用户不看 3D 缩略图也能预判氛围。

---

## 8. 本次实读与核实过的干净 URL 索引（均无查询参数）

**X 官方公开 oEmbed 查询的 6 条原推 + 1 条引用推（均为 HTTP 200）**
- `https://x.com/basit_designs/status/2136125287779774902`
- `https://x.com/WasimShips/status/2135393662125441124`
- `https://x.com/soltwagner/status/1999139518851469726`
- `https://x.com/xpg0970/status/2016313618904526979`
- `https://x.com/theJeremyMura/status/2136726634166149285`
- `https://x.com/supply_family/status/2057839005170024816`
- 交叉引用原推（Mockup Lab）：`https://x.com/mockup_lab/status/2016132719315497322` 与 `https://x.com/mockup_lab/status/2015809843374723266`

**本次 HTTP 200 实读到有效正文的公开网页**
- `https://www.recraft.ai/`
- `https://www.recraft.ai/mockup-generator`
- `https://mockuplab.shop/mockups`
- `https://mockuplab.shop/product/screen-41ml-mockup`
- `https://supply.family/robots.txt`（首页与 API 为 403，未读到正文）
- `https://icoon.co/`
- `https://mocku.co/`
- `https://minimalmockups.com/`
- `https://thumb.craftwork.design/`
- `https://wannathis.one/`
- `https://need3d.ru/`
- `https://ls.graphics/`
- `https://mockups.digital/`
- `https://grainient.supply/`
- `https://aligncanvas.com/`
- `https://ds.gallery/`

**本次打开但确认需登录、被验证拦截、失效或无正文的 URL（仅作状态存档，不建议访问）**
- `https://www.recraft.ai/home`（307 → 登录页）
- `https://supply.family/`（403 Cloudflare challenge）
- `https://akoyamockups.com/`（连接验证页，正文未读到）
- `https://mockuply.pro/`（域名出售停放页）
- `https://raytracing.io/`（跨域跳转至无关赌博内容，已失效）
- `https://www.xiaohongshu.com/explore/6aeaac8d000000001a032310`（返回「你访问的页面不见了」）
- `https://www.xiaohongshu.com/discovery/item/6aeaac8d000000001a032310`（同上）

**已解析跳转目标但未抓取正文的站点（仅记录跳转结果）**
- `https://refs.video/`（来自 Wasim 推文第一个短链）
