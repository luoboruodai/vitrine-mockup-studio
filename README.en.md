<div align="center">

<img src="build/icon.png" alt="Vitrine" width="128" />

# Vitrine · 范样橱窗

**Cross-platform 3D mockup staging studio for designers.**
**Late-night gallery × indie magazine × clay studio**

[![License MIT](https://img.shields.io/badge/License-MIT-d8ff4a?style=flat-square&labelColor=0c0c0e)](LICENSE)
![Platform macOS·Windows](https://img.shields.io/badge/Platform-macOS%20%C2%B7%20Windows-f2efe9?style=flat-square&labelColor=0c0c0e)
![Electron 45](https://img.shields.io/badge/Electron-45-f2efe9?style=flat-square&labelColor=0c0c0e)
![Three.js](https://img.shields.io/badge/Three.js-0.187-f2efe9?style=flat-square&labelColor=0c0c0e)
[![Release v1.0.0](https://img.shields.io/badge/Release-v1.0.0-d8ff4a?style=flat-square&labelColor=0c0c0e)](https://github.com/luoboruodai/vitrine-mockup-studio/releases)

English | [简体中文](README.md)

</div>

A *vitrine* is the glass display case of a gallery or concept store. Vitrine places your posters, UI screens, packaging labels, and apparel graphics into tactile, physically lit 3D scenes — where you light the set, frame the camera, typeset headlines, keyframe motion, and export stills or short clips in social-ready ratios, or batch-render from a headless CLI. Every model and lighting environment is generated procedurally on your machine; your assets and project files never leave your computer.

---

## Core Features

- **47 procedural 3D mockups**: 10 devices, 15 print & editorial pieces, 13 packaging objects, 4 apparel items, and 5 stage sets. Built in centimeter-scale Three.js geometry with zero external GLB or HDR file dependencies, backed by 18 PBR material presets (titanium, brushed metal, frosted glass, raw clay, cotton paper, denim, travertine, and more).
- **Gallery-grade studio lighting**: 8 procedural Lightformer environments (Softbox Studio, Dark Rim, Museum Skylight, Golden Hour, Cyber Neon, Concrete Loft, Clay White, Sunset Dune), environment intensity and rotation, solid / gradient / image / transparent backdrops, 4 floor modes (none, shadow, reflective, clay), full-frame-equivalent focal length with depth of field (aperture and focus distance), plus Bloom, chromatic aberration, exposure, contrast, and saturation post-processing.
- **Precision texture placement**: drag images and videos straight into the window and bind them to a model's media slots. Per-slot `cover` / `contain` / `stretch` fitting, UV offset, zoom, rotation, corner radius, and opacity, with Vitrine-branded placeholder textures on empty slots.
- **Editorial 2D text layers**: drag and double-click to typeset directly on the canvas, with font weight, tracking, line height, alignment, stroke, and backdrop controls. Exports share the exact vertical anchor math used by the DOM preview, so what you see is what renders.
- **Two-point & keyframe animation**: set a start and end pose for instant camera moves, or open the advanced timeline for tracks on camera position/target/focal length, object position/rotation/scale, text position/opacity/rotation, environment rotation, and backdrop opacity — with 11 easing curves and 10 one-click motion presets.
- **Aspect-locked & batch export**: lock the canvas and text layers into `auto`, `16:9`, `9:16`, `1:1`, `4:5`, `3:4`, `21:9`, or `4:3` frames so exports never stretch. Long edge up to 4096 px (dimensions rounded to even pixels). Stills in PNG / JPEG / WebP, video in MP4 / WebM / GIF, plus one-click batch export of 5 common social sizes.
- **Open project format & headless CLI**: projects save as `.vitrine.json` (legacy `.artfan.json` files still open). `cli/vitrine-render.mjs` drives a hidden Electron window through the exact same `src/export` pipeline for batch output.

## 47 Mockup Models

Model IDs, `name` (English), `nameZh` (Chinese UI label), and slot counts below are verified directly against `src/three/registry.ts` and the category barrel files (`devices/index.ts`, `print/index.ts`, `packaging/index.ts`, `apparel/index.ts`, `collections/index.ts`). **Slots** are texture slots that accept an image or video. **Key controls** are drawn from each model's real `params` specification.

### Devices (10)

| Model ID | Name (`name`) | Chinese UI (`nameZh`) | Slots | Key controls |
| --- | --- | --- | :---: | --- |
| `device-phone-pro` | Phone Pro | 旗舰直板手机 | 1 | Body & frame finish (titanium/aluminum/glass), camera bump, screen brightness (default startup model) |
| `device-phone-duo` | Phone Duo | 横向折叠双屏手机 | 2 | Separate cover and unfolded inner screens, fold angle, hinge visibility |
| `device-phone-flip` | Phone Flip | 竖向翻盖手机 | 2 | Cover window + inner display, flip angle, back panel finish |
| `device-tablet-pro` | Tablet Pro 13 | 13 英寸平板 | 1 | Keyboard folio, magnetic stylus, stand tilt angle |
| `device-laptop-pro` | Laptop Pro 14 | 14 英寸笔记本 | 1 | Lid angle, keyboard backlight, body finish |
| `device-watch-ultra` | Watch Ultra 49 | 49mm 运动手表 | 1 | Ocean / loop / leather band styles, case and strap colors |
| `device-monitor-studio` | Studio Monitor 27 | 27 英寸 5K 显示器 | 1 | Stand height, tilt angle, chassis finish, screen brightness |
| `device-glass-card` | Glass Card | 悬浮毛玻璃卡片 | 1 | Glass tint and frost level, 3:4 / 1:1 / 9:16 / 16:9 card ratios, stack count and thickness |
| `device-floating-screens` | Floating UI Stage | 悬浮手机与 UI 卡片 | 5 | Phone screen + 4 floating cards, spread distance, card count, float phase |
| `device-retro-computer` | Retro CRT All-in-One | 复古 CRT 一体机 | 1 | 4 body colors (cream/night/peach/mint), body width/height/depth, screen curvature and brightness, volume knob angle, ABS roughness, power LED |

### Print & Editorial (15)

| Model ID | Name (`name`) | Chinese UI (`nameZh`) | Slots | Key controls |
| --- | --- | --- | :---: | --- |
| `print-poster-hand` | Hand-Held A2 Poster | 双手持握海报 | 1 | Paper curl, paper tint, sculptural hands toggle and tone |
| `print-poster-wall` | Washi-Taped Wall Poster | 胶带贴墙海报 | 1 | Tape styles (washi/kraft/acid-lime/clear), tape count, paper ripple, wall color |
| `print-magazine-open` | Open Indie Magazine | 摊开独立杂志 | 2 | Independent left and right page artwork, opening angle, page curve, paper tone |
| `print-book-hardcover` | Hardcover Art Book | 精装画册 | 3 | Cover / spine / belly-band slots, linen / specialty paper / leather cover, book thickness, foil color |
| `print-business-card` | Business Card Stack | 名片叠放组 | 2 | Front & back slots, stack count and fan offset, cotton/black/kraft stock, edge paint color |
| `print-vinyl-sleeve` | 12" Vinyl Sleeve | 黑胶唱片封套 | 3 | Front & back sleeve + center label slots, record pull-out ratio, black or colored vinyl, sleeve wear |
| `print-tote-bag` | Canvas Tote Bag | 帆布手提袋 | 1 | Canvas color, bag width and height, handle length, body puffiness |
| `print-billboard-street` | Street Poster Wall | 街头海报墙 | 4 | 4 poster slots, single / diptych / 4-grid layouts, overlap amount, lightbox backlight, wall texture |
| `print-gallery-frame` | Gallery Picture Frame | 画廊装裱画框 | 1 | Oak / walnut / matte black / brushed aluminum frame, moulding and mat width, lean angle |
| `print-hanging-banner` | Hanging Exhibition Banner | 悬挂展览吊旗 | 1 | 3 aspect presets, fabric sway, hanging bar finish |
| `print-lightbox` | Slim LED Lightbox | 超薄 LED 灯箱 | 1 | Frame finish (matte black/silver/champagne/white), moulding width, backlight level, panel tilt, anti-glare cover |
| `print-poster-triptych` | Gallery Poster Triptych | 三联装裱海报 | 3 | Independent left/center/right artwork, frame finish & width, mat border & color, panel spacing, fan angle, paper curl |
| `print-magazine-cover` | Standing Magazine Cover Display | 立式杂志封面陈列 | 3 | Cover, spine, and back slots, cover width/height and spine thickness, cover opening angle and page curl, lean-back angle, cover finish and paper tone |
| `print-table-tent` | Triangular Table Tent Card | 桌面三角立牌 | 2 | Front & back 2:3 slots, panel width and overall height, panel tilt angle, print style (bordered/full), card finish and color |
| `print-paper-folder` | Cotton Paper Presentation Folder | 棉纸双折文件夹 | 1 | 1:√2 cover slot, opening angle (0–135°), pocket depth and edge tab toggle, panel width and folder height, paper curl and cover margin, paper finish/color and fiber relief |

### Packaging & Objects (13)

| Model ID | Name (`name`) | Chinese UI (`nameZh`) | Slots | Key controls |
| --- | --- | --- | :---: | --- |
| `pack-serum-pump` | Serum Pump Bottle | 真空精华按压瓶 | 1 | Wraparound label, frosted/gloss glass or ceramic body, pump finish, fill level, clear cap |
| `pack-dropper-bottle` | Dropper Bottle & Carton | 滴管精油瓶套装 | 3 | Bottle label + carton front/side slots, glass and liquid colors, dropper cap finish, carton toggle |
| `pack-cream-jar` | Cream Jar | 面霜罐 | 2 | Jar body label + lid-top decal, glass/ceramic/acrylic body, wood or metal lid, lid profile |
| `pack-cosmetic-tube` | Cosmetic Squeeze Tube | 洗面奶护手霜软管 | 1 | Tube front artwork, matte/gloss/pearlescent finish, squeeze deformation, flip or screw cap |
| `pack-beverage-can` | Craft Beverage Can 330ml | 330ml 精酿易拉罐 | 1 | Full-wrap body label, lid finish, pull-tab toggle, condensation droplets |
| `pack-rigid-box` | Rigid Lid & Base Gift Box | 天地盖礼盒 | 3 | Lid top/side + inner card slots, lid lift height, foil stamping, satin ribbon bow |
| `pack-mailer-box` | Corrugated Mailer Box | 飞机盒快递瓦楞盒 | 3 | Lid / tuck-flap / side print slots, S / M / L box sizes, opening angle, kraft/white/black stock |
| `pack-pouch-bag` | Stand-up Coffee Pouch | 自立咖啡豆袋 | 2 | Front and back artwork, kraft / matte film / foil / clear material, fill volume, degassing valve |
| `pack-candle-jar` | Scented Candle Jar | 香薰蜡烛杯 | 1 | Jar label, amber/frosted glass or clay body, wax color, wood / walnut / black iron lid |
| `pack-coffee-pouch` | Flat-Bottom Coffee Pouch 500g | 八边封自立咖啡袋 | 2 | Front & back artwork, matte/satin/kraft stock, pouch color & puffiness, print finish, tin-tie seal & degassing valve |
| `pack-paper-cup` | Takeaway Paper Coffee Cup 16oz | 外带咖啡纸杯 | 2 | Wrap & sleeve slots, paper texture and tint, lid style & color, insulating sleeve toggle and tint |
| `pack-perfume-bottle` | Square Glass Perfume Flacon | 方形厚底香水瓶 | 1 | 3:4 front label slot, bottle width/height and base thickness, glass finish and tint, liquid color and fill level, metal sprayer finish and cap toggle, label style (sticker/direct) |
| `pack-shopping-bag` | Boutique Paper Shopping Bag | 精品纸质购物袋 | 2 | Front & back 4:5 slots, bag width/height/depth and gusset inset, fullness, paper finish and bag color, rope/ribbon handles with rise and color, grommet finish |

### Apparel & Accessories (4)

| Model ID | Name (`name`) | Chinese UI (`nameZh`) | Slots | Key controls |
| --- | --- | --- | :---: | --- |
| `wear-hoodie-ghost` | Ghost Hoodie | 幽灵模特连帽卫衣 | 3 | Chest / back / sleeve prints, fabric color, washed fade, loftiness, hem spec lines |
| `wear-tee-flat` | Heavyweight Tee | 重磅平铺 T 恤 | 2 | Front & back prints, floating 3D or flat-lay mode, wrinkle strength, rolled sleeves |
| `wear-cap` | 6-Panel Cap | 六片式棒球帽 | 2 | Front graphic + side woven label, crown / brim / stitching colors, brim curve |
| `wear-hang-tag` | Hang Tag Set | 服装吊牌组 | 2 | Main & secondary tag fronts, cardstock and waxed cord colors, cord length, swing angle |

### Scenes & Stages (5)

| Model ID | Name (`name`) | Chinese UI (`nameZh`) | Slots | Key controls |
| --- | --- | --- | :---: | --- |
| `set-clay-arch` | Clay Arch Steps | 素白陶土拱门阶梯 | 0 | Staggered / symmetrical / minimal composition, arch count, clay palette, main plinth height |
| `set-stone-podium` | Stone Podium Set | 原石水磨石展台组 | 0 | Terrazzo / concrete / travertine / basalt material, podium count, spread spacing, height scale |
| `set-dune-stage` | Dune Stage | 暖沙丘陵舞台 | 0 | Warm sand / blush orange / moon white tones, dune height, wind ripple strength, podium count |
| `set-gallery-wall` | Gallery Corner | 画廊墙角 | 0 | Square tile / microcement / painted wall finishes, track spotlights, floor material, room size |
| `set-stair-niche` | Stair & Niche | 建筑壁龛与阶梯 | 0 | Clay palette, niche depth, shelf count, left-right mirror toggle |

> `set-*` models are pure architectural staging props with `0` texture slots by design — combine them with phones, posters, bottles, or garments to compose a full window display. Six official scene presets (4 static + 2 animated) are available from the **预设** (Presets) tab in the left sidebar.

## Download & Installation

Grab the build for your platform from GitHub Releases:

**https://github.com/luoboruodai/vitrine-mockup-studio/releases**

Artifacts follow `package.json`'s `artifactName` pattern `${productName}-${version}-${os}-${arch}.${ext}` (`Vitrine-1.0.0-<os>-<arch>.<ext>`). Always refer to the files listed on the Releases page.

| Platform | Architecture | Package type | Notes |
| --- | --- | --- | --- |
| macOS | Apple Silicon (arm64) | `.dmg` / `.zip` | Drag `Vitrine.app` into `/Applications` (or unzip and move it there) |
| macOS | Intel (x64) | `.dmg` / `.zip` | Same install flow for Intel Macs |
| Windows | x64 | NSIS installer (`.exe`) | Assisted wizard (non-one-click): choose install directory, desktop and Start Menu shortcuts |
| Windows | x64 | Portable (`.exe`) | Single-file executable, runs in place without installation |

> **Important — code signing and first-launch instructions**
>
> - **macOS (ad-hoc signed, not notarized by Apple)**: Current builds use an **ad-hoc signature** (`identity: "-"`, `hardenedRuntime: false`). They are **not signed with an Apple Developer ID certificate and not notarized by Apple**. After downloading from the web or receiving via AirDrop, macOS Gatekeeper may report that the app cannot be verified or is "damaged". To open it, use either method:
>   1. In **Applications**, **right-click `Vitrine.app` → Open**, then click **Open** again in the dialog (or go to **System Settings → Privacy & Security** and click **Open Anyway**); or
>   2. Run the following in Terminal after moving the app to `/Applications`:
>      ```bash
>      xattr -cr /Applications/Vitrine.app
>      ```
>      Launch the app normally afterwards.
> - **Windows (unsigned binary)**: Builds are not signed with an OV/EV code-signing certificate. If Microsoft SmartScreen shows the blue **"Windows protected your PC"** screen on first launch, click **"More info" → "Run anyway"** (on a Chinese Windows installation: 「**更多信息 → 仍要运行**」).

**Verification status (stated honestly)**: All 47 models were verified by rendering each one individually in the macOS Electron app during development. Windows packages build successfully, but **have not yet been tested on a physical Windows machine**. MP4 / WebM / GIF video encoding depends on WebCodecs encoder support in the host environment; the app probes format support at runtime and surfaces unavailable options in the export dialog.

## Quick Start

> The in-app UI copy is currently in Simplified Chinese. Model IDs, project JSON fields, and CLI flags are all in English. The **Chinese UI (`nameZh`)** column above maps each model to its card label in the left sidebar.

1. **Pick a mockup**: Browse or search the five categories in **样机库** (Mockups) on the left, then click a card or drag it onto the canvas (`device-phone-pro` is the default startup model). Or open **预设** (Presets) to load one of the 6 official scene presets.
2. **Import media & place artwork**: Drop images (`png / jpg / jpeg / webp / gif / svg / avif`) or videos (`mp4 / webm / mov`, playback depending on codecs supported by the bundled Chromium) directly into the window, or choose files from a slot card in the right-hand inspector. Adjust `cover` / `contain` / `stretch`, offset, zoom, rotation, corner radius, and opacity per slot.
3. **Light the set & add type**: In the right-hand scene controls, choose one of the 8 lighting environments and dial in backdrop, floor, focal length, depth of field, and post-processing. Add 2D text layers, drag them on the canvas, and double-click to edit (`Cmd/Ctrl + Enter` to commit, `Esc` to cancel). Everything stays local — nothing is uploaded.
4. **Animate**: Use the bottom timeline dock to set two-point start/end poses or open the advanced keyframe tracks for camera, objects, text, and environment. The timeline dock also offers the 10 built-in motion presets. Press `Space` to preview playback.
5. **Lock an aspect ratio & export**: Choose a ratio in the top bar or export dialog (e.g., `3:4` / `4:5` for RED/Instagram, `9:16` for Reels/TikTok, `16:9` for YouTube). The stage frame locks to that ratio so exports are unstretched. Press `Cmd/Ctrl + E` to export stills (PNG / JPEG / WebP) or video (MP4 / WebM / GIF — availability is probed live). Social batch export writes 16:9, 1:1, 9:16, 4:5, and 3:4 in one pass, then restores your previous aspect ratio.
6. **Save & automate**: Press `Cmd/Ctrl + S` to save `<name>.vitrine.json` (a `version: 1` JSON document). Opening projects accepts both `.vitrine.json` and legacy `.artfan.json`. For headless video renders, set the timeline duration (`timeline.duration`) in the app before saving.

## Headless CLI

The CLI entry point is `cli/vitrine-render.mjs` (`npm run cli` runs `node cli/vitrine-render.mjs`). It launches the Electron binary installed in `node_modules` with a **hidden window** against your built app and reuses the exact `src/export` pipeline (3D scene, materials, lighting, and 2D text compositing). It exits automatically when finished and cleans up temporary job files.

**Prerequisites**: Run `npm install` and `npm run build` first so `dist/index.html` and `dist-electron/main.js` exist. The CLI does not start the Vite dev server. On headless Linux, wrap commands with `xvfb-run -a`.

```bash
# Default: four PNGs at 16:9, 1:1, 9:16, 4:5 with a 2160 px long edge
node cli/vitrine-render.mjs --project ./poster.vitrine.json --out ./out

# Specific ratios (legacy .artfan.json project files are accepted too)
node cli/vitrine-render.mjs -p ./legacy-project.artfan.json -o ./out --sizes 3:4,4:5 --long-edge 1600

# 9:16 and 16:9 MP4 at 30 fps (clip duration comes from the project's timeline.duration)
node cli/vitrine-render.mjs -p ./product-motion.vitrine.json -o ./out --format mp4 --sizes 9:16,16:9 --fps 30 --long-edge 2160

# Transparent WebP and transparent WebM (VP9 alpha)
node cli/vitrine-render.mjs -p ./phone-case.vitrine.json -o ./out --sizes 1:1 --format webp --transparent
node cli/vitrine-render.mjs -p ./product-motion.vitrine.json -o ./out --format webm --transparent --long-edge 1080

# CI dry run (never spawns Electron) and JSON result summary
node cli/vitrine-render.mjs -p ./poster.vitrine.json -o ./out --dry-run
node cli/vitrine-render.mjs -p ./poster.vitrine.json -o ./out --format png --json > result.json
```

**Common options** (full reference and IPC/job-file protocol in [`cli/README.md`](cli/README.md), which also includes an English quick reference):

| Flag | Default | Description |
| --- | --- | --- |
| `--project, -p <path>` | required | Project path (`.vitrine.json` or `.artfan.json`, must have `version: 1` and `scene`) |
| `--out, -o <dir>` | required | Output directory (created automatically if missing) |
| `--sizes, -s <list>` | `16:9,1:1,9:16,4:5` | Comma-separated ratios: `auto / 16:9 / 9:16 / 1:1 / 4:5 / 3:4 / 21:9 / 4:3` |
| `--format, -f <fmt>` | `png` | `png / jpg / jpeg / webp / mp4 / webm / gif` |
| `--long-edge <px>` | `2160` | Long-edge pixels (`16`–`4096`); width and height are rounded to even numbers |
| `--fps <n>` | `30` | Frame rate (1–60); GIF is internally capped at 15 fps, 720 px long edge, and 300 frames |
| `--quality <0..1>` | `0.92` | Quality factor for `jpeg / webp / mp4 / webm` |
| `--transparent` | off | Keep alpha for `png / webp / webm` (VP9 alpha) and `gif` (1-bit binary transparency); `jpg / jpeg / mp4` composite over the scene backdrop color |
| `--name <prefix>` | project name | Output filename prefix: `<prefix>-<aspect>.<ext>` (e.g., `poster-9x16.png`) |
| `--timeout <sec>` | `300` image / `900` video | Timeout in seconds; times out by killing the child process with exit code `124` |
| `--json` / `--dry-run` | off | Emit a JSON summary / validate and print the render plan without launching Electron |

**Exit codes**:

| Code | Meaning |
| :---: | --- |
| `0` | All render tasks succeeded (or `--help` / `--dry-run` completed normally) |
| `1` | Invalid arguments, missing or malformed project file, renderer process exit, render failure, or missing output |
| `2` | Missing build artifacts (`dist/index.html`, `dist-electron/main.js`) or missing local Electron binary |
| `124` | Render timed out (exceeded `--timeout` seconds) |

**Backward compatibility**: Existing scripts calling `node cli/artfan-render.mjs ...` still work — the old file is now a thin compatibility shim that prints a deprecation line to stderr and forwards arguments and exit codes to `vitrine-render.mjs`. The main process also accepts legacy `--artfan-*` CLI flags and `ARTFAN_*` environment variables alongside `VITRINE_*`, though new scripts should use `cli/vitrine-render.mjs` and `VITRINE_*`.

## Keyboard Shortcuts

`⌘` is `Command` on macOS and `Ctrl` is `Ctrl` on Windows. Shortcuts yield to native text editing while an input field is focused.

| Shortcut / gesture | Action |
| --- | --- |
| `Space` | Play / pause animation |
| `⌘ / Ctrl + O` | Open project (`.vitrine.json`, also accepts `.artfan.json`) |
| `⌘ / Ctrl + S` | Save project (`.vitrine.json`) |
| `⌘ / Ctrl + E` | Open export dialog |
| `⌘ / Ctrl + Z` / `Shift + ⌘ / Ctrl + Z` | Undo / redo scene changes |
| `H` | Hide / show all floating HUD panels |
| `⌘ / Ctrl + Shift + H` | Toggle HUD via the native menu accelerator |
| `?` or `⌘ / Ctrl + /` | Open keyboard shortcuts & help modal |
| `Esc` | Close modal / cancel inline text editing |
| `Delete` or `Backspace` | Delete selected mockup or text layer (locked items are protected) |
| Left-drag / right-drag / scroll wheel | Orbit camera / pan camera / zoom camera |
| Drag text, double-click text, `⌘ / Ctrl + Enter` | Move text layer, edit text inline, commit text edit |
| `Alt + drag keyframe` | Disable frame snapping for fine timing adjustments |
| Right-click keyframe | Delete that keyframe |
| `Shift` / `Alt` + drag slider (or step number field) | Coarse step (×10) / fine step (×0.1) |
| Drag files into the window | Import images or videos into the asset library |

## Development & Build Commands

**Requirements**: Node.js ≥ 22.15 (an LTS release is recommended — `tests/alias-hooks.mjs` uses Node's built-in `module.registerHooks`) and npm.

```bash
npm install
npm run dev        # Starts Vite (http://127.0.0.1:5179) and Electron together
```

| Command | Description |
| --- | --- |
| `npm run dev` | Run Vite dev server and Electron concurrently (compiles `electron/` first) |
| `npm run dev:renderer` | Run only the Vite renderer dev server (browser preview; project save/open falls back to download/file picker) |
| `npm run dev:electron` | Compile main process and launch `electron .` directly (no Vite server — loads existing build output; prefer `npm run dev` for development) |
| `npm run typecheck` | Type-check renderer and main process (`tsc --noEmit`) |
| `npm test` | Run Node's native test runner: CSS & IPC contracts, brand guard, easings, texture placement, model registry, sampler, export sizing, and render guards |
| `npm run build` | Full production build: `typecheck` + `vite build` (`dist/`) + Electron main TypeScript compile (`dist-electron/`) |
| `npm run pack:mac` | Build an unpacked macOS `.app` directory (`--dir`) to inspect bundle structure quickly |
| `npm run dist:mac` | Build macOS DMG + ZIP for arm64 and x64 into `release/` |
| `npm run dist:win` | Build Windows NSIS installer + portable executable (x64) into `release/` |
| `npm run dist:all` | As defined in `package.json`, builds mac arm64 DMG and Windows x64 NSIS (use `dist:mac` / `dist:win` for full matrices) |
| `npm run cli -- --help` | Show headless batch renderer CLI help |

## Project Structure

```text
├── build/                    # App icons (icon.svg / png / icns / ico), social preview image, mac entitlements
├── cli/
│   ├── vitrine-render.mjs    # Headless batch renderer CLI (primary entry)
│   ├── artfan-render.mjs     # Legacy command-name compatibility shim
│   └── README.md             # Detailed CLI docs (includes English quick reference)
├── docs/
│   └── CONTRACTS.md          # Module boundaries, cross-team API signatures, IPC and CSS contracts
├── electron/                 # Electron main process, preload (contextBridge), shared IPC types & menus
├── src/
│   ├── types/scene.ts        # Core scene, media slots, timeline, export & VitrineBridge type contracts
│   ├── store/                # Zustand store, undo/redo history, .vitrine.json project I/O
│   ├── three/
│   │   ├── registry.ts       # Aggregates ALL_MODELS (47 models in 5 categories) and labels
│   │   ├── devices/          # Device mockups (10): 9 in this folder + 1 in collections/
│   │   ├── print/            # Print & editorial mockups (15): 10 in this folder + 5 in collections/
│   │   ├── packaging/        # Packaging & object mockups (13): 9 in this folder + 4 in collections/
│   │   ├── collections/      # Extended display mockups (10: lightbox / triptych / coffee pouch / paper cup / perfume bottle / shopping bag / magazine cover / table tent / retro CRT all-in-one / paper folder)
│   │   ├── apparel/          # Apparel (4) and stage set (5) models
│   │   ├── materials/        # 18 PBR material presets, procedural textures, color swatches
│   │   ├── media/            # Media ingestion, texture cache, placement fitting (cover/contain/stretch)
│   │   └── stage/            # R3F canvas, Lightformer environments, camera rig, backdrop dome, floor, post FX
│   ├── anim/                 # Keyframe tracks, 11 easings, pose sampler, and 10 motion presets
│   ├── export/               # Stills, MP4/WebM/GIF, text compositing, sizing & social batch export
│   ├── ui/
│   │   ├── kit/              # Base design-system components (Panel, Slider, ColorField, Modal, etc.)
│   │   └── panels/           # Top bar, left library, right inspector, timeline dock, export & help modals
│   ├── presets/              # Official scene presets barrel (OFFICIAL_PRESETS)
│   ├── cli-runner/           # Renderer-side headless job runner (runCliJob)
│   ├── App.tsx               # Aspect-locked stage frame and floating HUD layout
│   └── main.tsx              # Renderer entry and GPU texture cleanup hookup
├── tests/                    # node:test suites, contract guards, and brand guard
├── CHANGELOG.md              # Release notes (Keep a Changelog)
├── LICENSE                   # MIT License
└── package.json              # npm scripts, dependencies, and electron-builder configuration
```

## Tech Stack

| Layer | Technologies |
| --- | --- |
| Desktop shell & packaging | Electron 45 (`^45.8.2`), electron-builder 26 (`^26.18.0`) |
| UI & state | React 19 (`^19.3.0`), Zustand 5, Immer, lucide-react |
| 3D & post-processing | Three.js 0.187 (`^0.187.0`), React Three Fiber 9, drei, postprocessing / `@react-three/postprocessing` |
| Language & build | TypeScript (`^7.1.2`), Vite 8 (`^8.4.6`) |
| Encoding & muxing | WebCodecs (capability probing for H.264 / VP9 / AV1 / VP8), Mediabunny, mp4-muxer, webm-muxer, gifenc |
| Testing | Node's built-in `node:test` runner (with `tests/alias-hooks.mjs` resolving the `@/` alias) |

Architecture notes: every model and all 8 lighting environments are generated in code — the app never downloads external models or HDRI files at runtime. World units are centimeters (cm) and rotations are exposed in degrees. Electron security defaults are `contextIsolation: true` and `nodeIntegration: false`; the renderer talks to native capabilities exclusively through the `window.vitrine` contextBridge whitelist. The visual palette pairs ink black `#0c0c0e` and bone white `#f2efe9` with a single acid-lime accent `#d8ff4a`.

## Roadmap

Items below are planned work, **not shipped in the current release**:

- [ ] Apple Developer ID signing and notarization to eliminate manual Gatekeeper overrides
- [ ] Windows OV/EV code signing and SmartScreen reputation
- [ ] Real-hardware Windows testing (installer and portable) and a cross-platform video encoding compatibility matrix
- [ ] In-app auto-updates via `electron-updater`
- [ ] Additional vertical mockups and material packs (bookbinding, incense & fragrance, outdoor lightboxes) and exploration of custom model import
- [ ] Scene preset and project template sharing

## License

Released under the **MIT License**, copyright (c) 2026 `luoboruodai`. See [`LICENSE`](LICENSE) for the full text.

- Release history: [`CHANGELOG.md`](CHANGELOG.md)
- Module and interface contracts: [`docs/CONTRACTS.md`](docs/CONTRACTS.md)
