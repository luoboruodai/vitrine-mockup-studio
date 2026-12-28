# Vitrine · 范样橱窗 · 十二席位开发契约（主控定稿，禁止擅改）

> 唯一真值来源：`src/types/scene.ts`、`src/three/registry.ts`、`src/store/sceneStore.ts`。
> 这三份文件由主控独占，**任何子席位不得修改**。需要新增字段/action，写进交付汇报，由主控统一加。

> **Vitrine 1.0.0 品牌口径同步**：产品名统一为 `Vitrine` / `Vitrine · 范样橱窗`（npm 包名 `vitrine-mockup-studio`，`productName: "Vitrine"`，`appId: "app.vitrine.studio"`）。preload 桥对象统一为 `window.vitrine`（接口类型 `VitrineBridge`，不再暴露 `window.artfan`）；IPC 通道前缀统一为 `vitrine:*`；工程文件默认扩展名为 `.vitrine.json`（**读取必须向后兼容 `.artfan.json`**）；无头 CLI 主入口为 `cli/vitrine-render.mjs`（`cli/artfan-render.mjs` 仅作兼容转发 shim，主进程与 CLI 同时兼容读取旧 `--artfan-*` 参数与 `ARTFAN_*` 环境变量）。内部 CSS 类名与变量前缀 `af-` 属冻结实现细节，保持不变。

## 0. 产品定位

参考灵感：`https://mockup.superopc.app/`（全屏 3D 画布 + 极简悬浮胶囊 HUD + 两点动画 + 时间轴关键帧 + 环境光 + 焦距 + 导出）
融合 Pinterest 六大艺术青年向样机参考（见 `research/refs/`）：

1. `01-device-3d` — 悬浮手机与 UI 卡片空间层叠、暗色渐变反射地面、石块展台多设备、毛玻璃卡片
2. `02-branding-flat` — 手持海报、大字号独立杂志、皮革椅海报、橙黑品牌文具平铺、荧光吊旗
3. `03-packaging` — 白色陶土化妆品瓶罐、单色瓶族、滴管瓶+纸盒、金泵精华、漂浮植物瓶、硬盒套装
4. `04-apparel` — 背面印花卫衣、oversize 排版卫衣、幽灵模特卫衣+规格表、细节放大标注
5. `05-clay-art` — 白色陶土拱门阶梯、沙丘展台、极简建筑壁龛、干花静物
6. `06-gallery-y2k` — 汉字帆布包、胶带照片墙、瓷砖墙斜靠画框、街头海报墙

**设计基调（Vitrine · 范样橱窗）**：不是 Apple 官网冷白，而是「深夜画廊 + 独立杂志 + 陶土工作室」。
暖灰黑底（不是纯黑 `#000`）、骨白文字、荧光酸柠作为唯一强调色、衬线+等宽混排、细 1px 描边、微噪点。

## 1. 十二席位文件边界（两两互斥，越界即返工）

| 席位 | 代号 | 独占可写路径 | 禁碰 |
|---|---|---|---|
| S01 | `shell-electron` | `electron/**`、`build/**` | `src/**`、`package.json` |
| S02 | `materials` | `src/three/materials/**` | 其余全部 |
| S03 | `models-device` | `src/three/devices/**` | 其余全部 |
| S04 | `models-print` | `src/three/print/**` | 其余全部 |
| S05 | `models-packaging` | `src/three/packaging/**` | 其余全部 |
| S06 | `models-apparel-set` | `src/three/apparel/**` | 其余全部 |
| S07 | `scene-stage` | `src/three/stage/**` | 其余全部 |
| S08 | `media-mapping` | `src/three/media/**` | 其余全部 |
| S09 | `animation` | `src/anim/**` | 其余全部 |
| S10 | `export-cli` | `src/export/**`、`cli/**` | 其余全部 |
| S11 | `ui-panels` | `src/ui/panels/**` | `src/ui/kit/**`、其余全部 |
| S12 | `ui-kit-theme` | `src/ui/kit/**`、`src/styles/**` | `src/ui/panels/**`、其余全部 |

主控独占：`package.json`、`tsconfig*.json`、`vite.config.ts`、`index.html`、`src/main.tsx`、`src/App.tsx`、`src/types/**`、`src/store/**`、`src/three/registry.ts`、`docs/**`、`tests/**`。

## 2. 铁律

1. **禁止运行 `npm install` / `npm run build` / `vite` / `electron`**（主控独占构建）。允许运行 `npx tsc -p tsconfig.json --noEmit` 自查类型，但因为其他席位文件可能尚未写完，**只关注自己文件的报错**。
2. **禁止启动或杀死任何进程**，禁止碰用户浏览器。
3. 严格 TypeScript（`strict: true`），禁止 `any` 泛滥（Three 纹理处可用 `unknown` + 收窄）。路径别名 `@/` 指向 `src/`。
4. 全部 3D 模型**程序化参数建模**（Three.js 几何体 + R3F），**不引入外部 GLB/HDR 二进制下载依赖**，不联网。
5. 世界单位 **厘米（cm）**，旋转对外用**度**，内部用 `THREE.MathUtils.degToRad`。
6. 所有面向用户的文案用**简体中文**（专有名词保留英文）。

## 3. 跨席位接口签名（已定死，双方各自实现/调用）

### 3.1 S02 `materials` → `src/three/materials/index.ts`
```ts
import * as THREE from 'three';

export type MaterialPresetId =
  | 'aluminum' | 'titanium' | 'matte-plastic' | 'gloss-plastic'
  | 'glass' | 'frosted-glass' | 'ceramic' | 'clay'
  | 'paper' | 'kraft' | 'fabric' | 'denim' | 'leather'
  | 'brushed-metal' | 'gold' | 'concrete' | 'stone' | 'vinyl';

export interface MaterialOptions {
  color?: string;
  roughness?: number;
  metalness?: number;
  opacity?: number;
  transmission?: number;
  ior?: number;
  thickness?: number;
  clearcoat?: number;
  sheen?: number;
  map?: THREE.Texture | null;
  emissiveMap?: THREE.Texture | null;
  emissiveIntensity?: number;
}

/** 按预设创建 PBR 材质（调用方负责 dispose，或用 usePresetMaterial 自动管理） */
export function createPresetMaterial(id: MaterialPresetId, opts?: MaterialOptions): THREE.Material;
export function usePresetMaterial(id: MaterialPresetId, opts?: MaterialOptions): THREE.Material;
/** 屏幕自发光材质：无光照死黑、带轻微玻璃反射 */
export function createScreenMaterial(map: THREE.Texture | null, emissiveIntensity?: number): THREE.MeshPhysicalMaterial;
/** 程序化贴图：织物纹理 / 纸张颗粒 / 混凝土噪点 / 拉丝金属 / 水波纹（CanvasTexture，可缓存） */
export function getProceduralTexture(kind: 'fabric' | 'paper' | 'concrete' | 'brushed' | 'noise' | 'ribbed', size?: number): THREE.CanvasTexture;
export const MATERIAL_PRESETS: { id: MaterialPresetId; label: string }[];
```

### 3.2 S08 `media-mapping` → `src/three/media/index.ts`
```ts
import * as THREE from 'three';
import type { MediaAsset, MediaPlacement, MediaSlotSpec } from '@/types/scene';

/** 从 store.assets 取素材并返回已应用 cover/contain/stretch + offset/zoom/rotation 的 THREE.Texture */
export function useSlotTexture(asset: MediaAsset | null, placement: MediaPlacement, slotAspect: number): THREE.Texture | null;
/** 非 Hook 版本（导出管线用） */
export function applyPlacementToTexture(tex: THREE.Texture, placement: MediaPlacement, texAspect: number, slotAspect: number): void;
/** 把本地 File / 路径读成 MediaAsset（含图片尺寸、视频时长与首帧） */
export function ingestFile(file: File): Promise<MediaAsset>;
export function ingestDataUrl(name: string, dataUrl: string): Promise<MediaAsset>;
/** 释放纹理与视频元素缓存 */
export function disposeMediaCache(): void;
/** 拖拽文件到窗口的 Hook，返回拖入的 MediaAsset[] */
export function useFileDrop(onAssets: (assets: MediaAsset[]) => void): { dragging: boolean };
```

### 3.3 S07 `scene-stage` → `src/three/stage/index.ts`
```ts
export { SceneCanvas } from './SceneCanvas';      // <Canvas> 封装：DPR、色调映射、阴影、后期
export { StageRig } from './StageRig';            // 环境光 + 地面(阴影/反射/陶土) + 背景(色/渐变/图/透明)
export { CameraRig } from './CameraRig';          // 焦距→FOV 换算、OrbitControls、聚焦、自动旋转
export { SceneObjects } from './SceneObjects';    // 遍历 store.objects，查 registry，喂 slots 渲染，处理选中高亮与点击
export { PostFX } from './PostFX';                // Bloom / Vignette / Noise / 色差 / 曝光对比饱和
export { HDRI_PRESETS } from './hdriPresets';     // 8 个程序化 Lightformer 环境，无外部 HDR 文件
export function registerCanvasGetter(fn: () => HTMLCanvasElement | null): void; // 供导出管线取画布
export function getActiveCanvas(): HTMLCanvasElement | null;
export function renderFrameAt(time: number): Promise<void>; // 导出时精确步进渲染一帧
```

### 3.4 S09 `animation` → `src/anim/index.ts`
```ts
import type { AnimatablePath, EasingId, Keyframe, KeyframeTrack, SceneStoreState } from '@/types/scene';

export const EASINGS: Record<EasingId, (t: number) => number>;
export const EASING_LABELS: Record<EasingId, string>;
/** 求某轨道在 time 秒的值 */
export function sampleTrack(track: KeyframeTrack, time: number): number | [number, number, number] | null;
/** 计算整个场景在 time 秒的状态补丁（含 simple 两点动画 + tracks） */
export function evaluateAt(state: SceneStoreState, time: number): EvaluatedPose;
export interface EvaluatedPose {
  camera: Partial<SceneStoreState['camera']>;
  objectTransforms: Record<string, SceneStoreState['camera'] extends never ? never : import('@/types/scene').Transform>;
  textPatches: Record<string, Partial<import('@/types/scene').TextLayer>>;
  envRotation?: number;
}
/** 关键帧增删改（返回新 tracks，不直接改 store） */
export function upsertKeyframe(tracks: KeyframeTrack[], path: AnimatablePath, label: string, kf: Omit<Keyframe, 'id'>): KeyframeTrack[];
export function removeKeyframe(tracks: KeyframeTrack[], trackId: string, kfId: string): KeyframeTrack[];
/** 内置运镜/动效预设：一键生成 tracks */
export const MOTION_PRESETS: { id: string; nameZh: string; blurb: string; duration: number; build: (state: SceneStoreState) => KeyframeTrack[] }[];
```

### 3.5 S10 `export-cli` → `src/export/index.ts`
```ts
import type { ExportSettings } from '@/types/scene';

export interface ExportResult { blob: Blob; fileName: string; mime: string; width: number; height: number; durationMs: number }
export async function exportStill(settings: ExportSettings): Promise<ExportResult>;
export async function exportVideo(settings: ExportSettings, onProgress?: (p: number) => void, signal?: AbortSignal): Promise<ExportResult>;
export async function downloadResult(res: ExportResult): Promise<string | null>; // Electron 走 IPC 保存对话框，浏览器走 <a download>
export function getSupportedVideoFormats(): { mp4: boolean; webm: boolean; gif: boolean; transparentWebm: boolean };
export function computeExportSize(longEdge: number, aspect: string, viewportW: number, viewportH: number): { width: number; height: number };
```
以及 `cli/vitrine-render.mjs`：无头 Electron 批量渲染工具，读 `.vitrine.json` 工程批量出图/出片（兼容读取 `.artfan.json`；旧路径 `cli/artfan-render.mjs` 仅作兼容转发 shim）。日志前缀为 `[vitrine-cli]`，环境变量使用 `VITRINE_CLI` / `VITRINE_HEADLESS` / `VITRINE_CLI_JOB` / `VITRINE_CLI_RESULT` / `VITRINE_CLI_PROJECT` / `VITRINE_CLI_OUT` / `VITRINE_RENDERER_QUERY`（同时兼容旧 `ARTFAN_*` 与 `--artfan-*` 读取）。

### 3.6 S12 `ui-kit-theme` → `src/ui/kit/index.ts` + `src/styles/*.css`
```ts
// 所有组件只接收 className 追加，不覆盖基础类；全部支持 disabled
export function Panel(props: { title?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }): JSX.Element;
export function Section(props: { title: string; defaultOpen?: boolean; right?: React.ReactNode; children: React.ReactNode }): JSX.Element;
export function Slider(props: { label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (v: number) => void; format?: (v: number) => string; disabled?: boolean }): JSX.Element;
export function ColorField(props: { label: string; value: string; onChange: (v: string) => void; presets?: string[] }): JSX.Element;
export function Toggle(props: { label: string; checked: boolean; onChange: (v: boolean) => void }): JSX.Element;
export function Segmented<T extends string>(props: { value: T; options: { value: T; label: string; icon?: React.ReactNode }[]; onChange: (v: T) => void; size?: 'sm' | 'md' }): JSX.Element;
export function SelectField(props: { label?: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void }): JSX.Element;
export function NumberField(props: { label: string; value: number; step?: number; min?: number; max?: number; unit?: string; onChange: (v: number) => void }): JSX.Element;
export function TextField(props: { label?: string; value: string; placeholder?: string; multiline?: boolean; onChange: (v: string) => void }): JSX.Element;
export function IconButton(props: { title: string; active?: boolean; onClick?: () => void; children: React.ReactNode; variant?: 'ghost' | 'pill' | 'solid'; className?: string }): JSX.Element;
export function Button(props: { children: React.ReactNode; onClick?: () => void; variant?: 'primary' | 'ghost' | 'danger'; size?: 'sm' | 'md'; disabled?: boolean; className?: string }): JSX.Element;
export function Modal(props: { open: boolean; title: string; onClose: () => void; children: React.ReactNode; width?: number }): JSX.Element;
export function ToastHost(): JSX.Element;   // 读 store.toasts
export function ParamControls(props: { specs: ParamSpec[]; values: ParamBag; onChange: (key: string, value: ParamValue) => void }): JSX.Element;
```

### 3.7 S11 `ui-panels` → `src/ui/panels/index.ts`
```ts
export function TopBar(): JSX.Element;          // 顶部悬浮胶囊：侧栏开关 / 品牌+项目名 / 画质 / 画幅 / 环境 / 导出
export function LeftSidebar(): JSX.Element;     // 样机库 | 预设 | 图层 | 素材（Tab 切换）
export function RightInspector(): JSX.Element;  // 对象属性（含 ParamControls + 媒体槽位 + XYZ 变换）| 场景 | 文字
export function TimelineDock(): JSX.Element;    // 底部胶囊：动画开关 / 设起始 / 设结束 / 播放 / 时长 / 展开高级时间轴
export function TextOverlayLayer(): JSX.Element;// 画布上可拖拽的 2D 文字图层
export function ExportDialog(): JSX.Element;    // 导出弹窗（图片/视频/批量、进度、格式可用性提示）
export function HelpModal(): JSX.Element;       // 快捷键说明
```

### 3.8 S01 `shell-electron` → IPC 通道（与 `VitrineBridge` 一一对应，preload 挂载于 `window.vitrine`）
- `vitrine:save-file` ← `SaveFileOptions` → `{ canceled, filePath? }`（`saveFile(opts)`）
- `vitrine:open-media` → `{ canceled, files: { name, path, size }[] }`（`openMediaFiles()`）
- `vitrine:read-data-url` ← `filePath` → `string`（`readFileAsDataUrl(filePath)`）
- `vitrine:save-project` ← `{ json, suggestedName }` → `{ canceled, filePath? }`（`saveProject(json, suggestedName)`）
- `vitrine:open-project` → `{ canceled, filePath?, json? }`（`openProject()`）
- `vitrine:reveal` ← `filePath`（`revealInFolder(filePath)`）
- `vitrine:app-info` → `{ version, platform, arch }`（`getAppInfo()`）
- `vitrine:save-file-silent` ← `{ filePath, dataBase64 }` → `{ filePath, bytesWritten }`（`saveFileSilent(opts)`，CLI 批量导出用）
- `vitrine:menu` ← 主进程推送菜单动作 ID（`onMenuAction(cb)` 订阅，返回取消订阅函数；动作 ID 保持 `open-project` / `save-project` / `export` / `toggle-hud` / `toggle-play` / `undo` / `redo` / `open-help` 不变）

要求：`contextIsolation: true`、`nodeIntegration: false`、`sandbox: false`（preload 用 contextBridge）、仅通过 `contextBridge.exposeInMainWorld('vitrine', bridge)` 暴露桥对象、macOS 隐藏式标题栏 `titleBarStyle: 'hiddenInset'`、Windows 深色标题栏、中文应用菜单、快捷键 `Cmd/Ctrl+O` 打开工程、`Cmd/Ctrl+S` 保存、`Cmd/Ctrl+E` 导出、`Cmd/Ctrl+Shift+H` 隐藏 HUD。工程对话框过滤器为 `vitrine.json` / `artfan.json` / `json`，默认保存名以 `.vitrine.json` 结尾；环境变量前缀 `VITRINE_*`（`VITRINE_DEVTOOLS` 等，`VITE_DEV_SERVER_URL` 不变），CLI 参数 `--vitrine-cli=1` / `--vitrine-cli-job=` / `--vitrine-cli-result=` / `--vitrine-headless=1`（均向后兼容旧 `ARTFAN_*` 环境变量与 `--artfan-*` 参数）。

## 4. DOM 类名与 CSS 契约（防跨席位样式漂移）

S12 在 `src/styles/tokens.css`、`src/styles/base.css`、`src/styles/kit.css`、`src/styles/panels.css` 中实现；S11 在 JSX 中**只能使用以下类名**（外加 `kit` 组件）：

- 布局壳：`.af-shell`、`.af-viewport`、`.af-hud-top`、`.af-hud-bottom`、`.af-sidebar`、`.af-inspector`
- 胶囊与按钮：`.af-pill`、`.af-pill--active`、`.af-pill-group`、`.af-icon-btn`、`.af-btn`、`.af-btn--primary`、`.af-btn--ghost`、`.af-btn--danger`
- 面板：`.af-panel`、`.af-panel__head`、`.af-panel__body`、`.af-section`、`.af-section__head`、`.af-row`、`.af-label`、`.af-value`
- 控件：`.af-slider`、`.af-swatch`、`.af-segmented`、`.af-select`、`.af-input`、`.af-toggle`
- 卡片与列表：`.af-card`、`.af-card--selected`、`.af-grid-2`、`.af-grid-3`、`.af-layer-row`、`.af-slot`、`.af-slot--filled`
- 时间轴：`.af-timeline`、`.af-timeline__track`、`.af-timeline__kf`、`.af-timeline__playhead`、`.af-timeline__ruler`
- 文字层：`.af-text-layer`、`.af-text-layer--selected`
- 反馈：`.af-toast`、`.af-toast--success`、`.af-toast--error`、`.af-modal`、`.af-backdrop`、`.af-empty`、`.af-dropzone`、`.af-dropzone--active`

设计 Token（CSS 变量，S12 定义，S11 可用 `var(--xxx)`）：
```
--af-bg: #0c0c0e        --af-surface: #141418    --af-surface-2: #1c1c22
--af-line: #2a2a32      --af-line-strong: #3a3a46
--af-text: #f2efe9      --af-text-dim: #9b978f   --af-text-mute: #66635d
--af-accent: #d8ff4a    --af-accent-ink: #111208
--af-warm: #e8dcc8      --af-danger: #ff6b5b
--af-radius: 10px       --af-radius-lg: 16px     --af-radius-pill: 999px
--af-font-sans / --af-font-serif / --af-font-mono
--af-blur: blur(18px) saturate(140%)
--af-shadow-hud: 0 8px 32px rgba(0,0,0,.45)
--af-ease: cubic-bezier(0.2109, 0, 1, 0.1595)
```

## 5. 模型 ID 命名规范（S03–S06 必须遵守）

- S03 `device-*`：`device-phone-pro`（默认初始样机，**必须存在**）、`device-phone-duo`、`device-phone-flip`、`device-tablet-pro`、`device-laptop-pro`、`device-watch-ultra`、`device-monitor-studio`、`device-glass-card`、`device-floating-screens`
- S04 `print-*`：`print-poster-hand`、`print-poster-wall`、`print-magazine-open`、`print-book-hardcover`、`print-business-card`、`print-vinyl-sleeve`、`print-tote-bag`、`print-billboard-street`、`print-gallery-frame`、`print-hanging-banner`
- S05 `pack-*`：`pack-serum-pump`、`pack-dropper-bottle`、`pack-cream-jar`、`pack-cosmetic-tube`、`pack-beverage-can`、`pack-rigid-box`、`pack-mailer-box`、`pack-pouch-bag`、`pack-candle-jar`
- S06 `wear-*` / `set-*`：`wear-hoodie-ghost`、`wear-tee-flat`、`wear-cap`、`wear-hang-tag`、`set-clay-arch`、`set-stone-podium`、`set-dune-stage`、`set-gallery-wall`、`set-stair-niche`

每个模型必须提供：准确的中文名 `nameZh`、一句有格调的 `blurb`、合理 `focusDistance`、至少 1 个 `MediaSlotSpec`（`set-*` 可为 0 个）、有意义的 `params`（配色/材质/尺寸/开关）。
