/**
 * S11 `ui-panels` — 场景检查器「背景」区：颜色 / 渐变 / 图片 / 透明 + 素材取色配色
 */

import { useMemo, useRef, useState } from 'react';
import type React from 'react';
import { Plus, Shuffle, Trash, Upload } from 'lucide-react';
import type { BackdropMode, BackdropState, GradientStop, GradientType, MediaAsset } from '@/types/scene';
import { uid, useSceneStore } from '@/store/sceneStore';
import { getModel } from '@/three/registry';
import { ColorField, IconButton, Section, Segmented, Slider } from '@/ui/kit';
import { COLOR_PRESETS } from '../constants';
import { pickAndIngestMedia } from '../hooks';

const MODE_OPTIONS: { value: BackdropMode; label: string }[] = [
  { value: 'color', label: '纯色' },
  { value: 'gradient', label: '渐变' },
  { value: 'image', label: '图片' },
  { value: 'transparent', label: '透明' },
];

const GRADIENT_TYPE_OPTIONS: { value: GradientType; label: string }[] = [
  { value: 'linear', label: '线性' },
  { value: 'radial', label: '径向' },
];

const SCHEME_OPTIONS: { id: SchemeId; label: string; hint: string }[] = [
  { id: 'rich', label: '同色系', hint: '按取色来源生成同色系深浅渐变' },
  { id: 'analogous', label: '邻近色', hint: '融合素材邻近色相生成渐变' },
  { id: 'clay', label: '陶土底', hint: '带素材色倾向的暖灰陶土底渐变' },
];

const CHECKER_BG =
  'repeating-conic-gradient(var(--af-surface-2) 0% 25%, var(--af-bg) 0% 50%) 50% / 12px 12px';

type SchemeId = 'rich' | 'analogous' | 'clay';

interface SampledPalette {
  h1: number;
  s1: number;
  l1: number;
  h2: number;
  s2: number;
  hasSecondary: boolean;
  monochrome: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function rgbToHsl(r255: number, g255: number, b255: number): { h: number; s: number; l: number } {
  const r = r255 / 255;
  const g = g255 / 255;
  const b = b255 / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;
  return { h: (h + 360) % 360, s, l };
}

function hslToHex(hDeg: number, sIn: number, lIn: number): string {
  const h = ((hDeg % 360) + 360) % 360;
  const s = clamp(sIn, 0, 1);
  const l = clamp(lIn, 0, 1);
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = h / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hp < 1) [r1, g1, b1] = [c, x, 0];
  else if (hp < 2) [r1, g1, b1] = [x, c, 0];
  else if (hp < 3) [r1, g1, b1] = [0, c, x];
  else if (hp < 4) [r1, g1, b1] = [0, x, c];
  else if (hp < 5) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  const m = l - c / 2;
  const toHex = (v: number) =>
    Math.round(clamp(v + m, 0, 1) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r1)}${toHex(g1)}${toHex(b1)}`;
}

function hueDist(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

/** 仅 http(s) 远程地址开启 CORS；file:/data:/blob: 不设 crossOrigin（与 textureCache 一致，避免 file:// 下加载失败或污染画布） */
function applyCorsIfRemote(el: HTMLImageElement | HTMLVideoElement, url: string): void {
  if (/^https?:\/\//i.test(url.trim())) el.crossOrigin = 'anonymous';
}

async function loadSampleElement(asset: MediaAsset): Promise<{
  el: HTMLImageElement | HTMLVideoElement;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (asset.kind === 'image') {
    const img = new Image();
    applyCorsIfRemote(img, asset.url);
    img.decoding = 'async';
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('图片读取超时，请重试')), 8000);
      img.onload = () => {
        window.clearTimeout(timer);
        resolve();
      };
      img.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('图片解码失败，无法取色'));
      };
      img.src = asset.url;
    });
    return {
      el: img,
      width: img.naturalWidth || asset.width || 1,
      height: img.naturalHeight || asset.height || 1,
      cleanup: () => {
        img.src = '';
      },
    };
  }

  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  applyCorsIfRemote(video, asset.url);
  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('视频画面读取超时，请重试')), 8000);
    video.onloadeddata = () => {
      window.clearTimeout(timer);
      resolve();
    };
    video.onerror = () => {
      window.clearTimeout(timer);
      reject(new Error('视频无法解码，无法取色'));
    };
    video.src = asset.url;
    video.load();
  });
  return {
    el: video,
    width: video.videoWidth || asset.width || 1,
    height: video.videoHeight || asset.height || 1,
    cleanup: () => {
      video.pause();
      video.onloadeddata = null;
      video.onerror = null;
      video.removeAttribute('src');
      video.load();
    },
  };
}

/** 纯 Canvas 32×32 降采样取色：滤掉近黑/近白/极低饱和像素，按 12 个色相桶权重取前二主色 */
async function samplePaletteFromAsset(asset: MediaAsset): Promise<SampledPalette> {
  const src = await loadSampleElement(asset);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('当前环境不支持画布取色');

    // 居中 cover 裁切铺满 32×32，避免黑边/白边干扰权重
    const scale = Math.max(32 / src.width, 32 / src.height);
    const dw = src.width * scale;
    const dh = src.height * scale;
    ctx.drawImage(src.el, (32 - dw) / 2, (32 - dh) / 2, dw, dh);

    let data: Uint8ClampedArray;
    try {
      data = ctx.getImageData(0, 0, 32, 32).data;
    } catch {
      throw new Error('该素材受跨域保护，无法读取像素颜色；请换用本地导入的素材');
    }

    const buckets = Array.from({ length: 12 }, (_, i) => ({
      center: i * 30 + 15,
      w: 0,
      cos: 0,
      sin: 0,
      s: 0,
      l: 0,
    }));
    let vividCount = 0;
    let allCount = 0;
    let sumL = 0;
    let sumS = 0;

    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 128) continue;
      const { h, s, l } = rgbToHsl(data[i], data[i + 1], data[i + 2]);
      allCount += 1;
      sumL += l;
      sumS += s;
      // 过滤近黑、近白与极低饱和像素
      if (l < 0.08 || l > 0.92 || s < 0.14) continue;
      const b = buckets[Math.floor(h / 30) % 12];
      const weight = s * (1 - Math.abs(2 * l - 1)) + 0.05;
      const rad = (h * Math.PI) / 180;
      b.w += weight;
      b.cos += Math.cos(rad) * weight;
      b.sin += Math.sin(rad) * weight;
      b.s += s * weight;
      b.l += l * weight;
      vividCount += 1;
    }

    if (vividCount < 12) {
      // 灰度/单色截图：回退为低饱和暖中性色，配合画面明度
      const lAvg = allCount > 0 ? sumL / allCount : 0.5;
      const sAvg = allCount > 0 ? sumS / allCount : 0.1;
      const s0 = clamp(sAvg * 2, 0.08, 0.18);
      return { h1: 32, s1: s0, l1: lAvg, h2: 32, s2: s0, hasSecondary: false, monochrome: true };
    }

    const ranked = buckets
      .filter((b) => b.w > 0)
      .map((b) => ({
        ...b,
        hue: ((Math.atan2(b.sin, b.cos) * 180) / Math.PI + 360) % 360,
      }))
      .sort((a, b) => b.w - a.w);

    const top = ranked[0];
    const second = ranked.slice(1).find((b) => hueDist(b.hue, top.hue) >= 36);
    return {
      h1: top.hue,
      s1: clamp(top.s / top.w, 0.15, 0.75),
      l1: clamp(top.l / top.w, 0.1, 0.85),
      h2: second ? second.hue : (top.hue + 28) % 360,
      s2: second ? clamp(second.s / second.w, 0.15, 0.75) : clamp(top.s / top.w, 0.15, 0.75),
      hasSecondary: Boolean(second),
      monochrome: false,
    };
  } finally {
    src.cleanup();
  }
}

/** 暗部色相偏移方向：暖色向红/琥珀压暗、冷色向青/蓝/紫加深，避开 60–100° 黄绿浑浊带 */
function shadeHueShift(h: number, amount: number): number {
  const warmSide = h < 80 || h >= 340;
  const dir = warmSide ? -1 : 1;
  return (((h + dir * amount) % 360) + 360) % 360;
}

/** 三种配色映射：同色系深浅（深画廊底）/ 邻近色渐变 / 陶土中性底（浅暖纸感） */
function buildSchemeStops(p: SampledPalette, scheme: SchemeId): [string, string] {
  if (scheme === 'rich') {
    // 同色系深浅：暗部只向邻近暖/冷端偏移 10°，不与第二主色跨色相插值（避免互补混出脏绿/脏灰）
    const hTop = p.h1;
    const hBottom = shadeHueShift(p.h1, 10);
    const lTop = p.monochrome ? 0.22 : clamp(0.12 + p.l1 * 0.32, 0.16, 0.36);
    const lBottom = Math.max(0.06, lTop * 0.42);
    return [
      hslToHex(hTop, clamp(p.s1 * 0.72, 0.14, 0.52), lTop),
      hslToHex(hBottom, clamp(p.s1 * 0.82, 0.16, 0.56), lBottom),
    ];
  }
  if (scheme === 'analogous') {
    // 邻近色：以主色为锚，暗部向不经过黄绿带的邻近方向偏 18–30°，永不与互补色对冲
    const dh = ((p.h2 - p.h1 + 540) % 360) - 180;
    const amount = !p.hasSecondary ? 24 : clamp(Math.abs(dh), 18, 30);
    const hA = p.h1;
    const hB = shadeHueShift(p.h1, amount);
    const sA = clamp(p.s1 * 0.85, 0.18, 0.58);
    const sB = clamp((p.hasSecondary ? p.s2 : p.s1) * 0.85, 0.18, 0.58);
    return [hslToHex(hA, sA, 0.3), hslToHex(hB, sB, 0.14)];
  }
  // clay：固定暖陶土色相带，饱和度随素材浓淡微调，得到稳定的灰泥/陶土纸感底
  return [
    hslToHex(30, clamp(p.s1 * 0.38, 0.12, 0.24), 0.84),
    hslToHex(24, clamp(p.s2 * 0.42, 0.14, 0.26), 0.64),
  ];
}

/** 画廊安全随机配色：低饱和、明度跨度克制、邻近色小跨度渐变（不生成刺眼彩虹色） */
function randomGalleryPalette(): { stops: [string, string]; angle: number } {
  const families: { h: number; s: number; lTop: number; lBottom: number }[] = [
    { h: 220, s: 0.28, lTop: 0.23, lBottom: 0.1 }, // 墨蓝夜画廊
    { h: 116, s: 0.17, lTop: 0.26, lBottom: 0.12 }, // 苔原灰绿
    { h: 23, s: 0.33, lTop: 0.31, lBottom: 0.14 }, // 陶土暖砖
    { h: 40, s: 0.27, lTop: 0.86, lBottom: 0.7 }, // 暖砂石膏
    { h: 212, s: 0.09, lTop: 0.26, lBottom: 0.11 }, // 冷石灰
    { h: 160, s: 0.23, lTop: 0.22, lBottom: 0.1 }, // 墨绿松林
    { h: 348, s: 0.23, lTop: 0.24, lBottom: 0.11 }, // 酒渍深浆果
    { h: 45, s: 0.24, lTop: 0.9, lBottom: 0.76 }, // 宣纸米白
  ];
  const f = families[Math.floor(Math.random() * families.length)];
  const h1 = f.h + randRange(-8, 8);
  const h2 = (h1 + randRange(-18, 18) + 360) % 360;
  const s = clamp(f.s + randRange(-0.04, 0.04), 0.06, 0.42);
  const angles = [135, 150, 165, 180];
  return {
    stops: [
      hslToHex(h1, s, f.lTop + randRange(-0.03, 0.03)),
      hslToHex(h2, s, f.lBottom + randRange(-0.02, 0.02)),
    ],
    angle: angles[Math.floor(Math.random() * angles.length)],
  };
}

function hexToRgb(hex: string): [number, number, number] | null {
  const raw = hex.trim().replace(/^#/, '');
  const full = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
}

function mixHex(a: string, b: string, t: number): string {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  if (!ca || !cb) return a || b;
  const ch = (i: number) =>
    Math.round(ca[i] + (cb[i] - ca[i]) * t)
      .toString(16)
      .padStart(2, '0');
  return `#${ch(0)}${ch(1)}${ch(2)}`;
}

export function SceneBackdropSection(): React.JSX.Element {
  const backdrop = useSceneStore((s) => s.backdrop);
  const assets = useSceneStore((s) => s.assets);
  const objects = useSceneStore((s) => s.objects);
  const selectedObjectId = useSceneStore((s) => s.selectedObjectId);
  const activeSlot = useSceneStore((s) => s.activeSlot);
  const showEnvBackground = useSceneStore((s) => s.environment.showAsBackground);
  const patchBackdrop = useSceneStore((s) => s.patchBackdrop);
  const patchEnvironment = useSceneStore((s) => s.patchEnvironment);
  const addAssets = useSceneStore((s) => s.addAssets);
  const toast = useSceneStore((s) => s.toast);

  const [extracting, setExtracting] = useState(false);
  const paletteCacheRef = useRef<{ assetId: string; palette: SampledPalette } | null>(null);
  const stopsListRef = useRef<HTMLDivElement | null>(null);

  const imageAssets = useMemo(() => assets.filter((a) => a.kind === 'image'), [assets]);

  // 取色来源优先级：当前粘贴目标槽位 > 选中样机第一个已填槽位 > 最新导入的图片/视频
  const sourceAsset = useMemo((): MediaAsset | null => {
    const findAsset = (id?: string | null) =>
      id ? assets.find((a) => a.id === id) ?? null : null;

    if (activeSlot) {
      const targetObj = objects.find((o) => o.id === activeSlot.objectId);
      const fromActive = findAsset(targetObj?.media[activeSlot.slotId]?.assetId);
      if (fromActive) return fromActive;
    }
    if (selectedObjectId) {
      const obj = objects.find((o) => o.id === selectedObjectId);
      const def = obj ? getModel(obj.modelId) : undefined;
      if (obj && def) {
        for (const spec of def.slots) {
          const found = findAsset(obj.media[spec.id]?.assetId);
          if (found) return found;
        }
      }
    }
    for (let i = assets.length - 1; i >= 0; i--) {
      if (assets[i].kind === 'image') return assets[i];
    }
    return null;
  }, [activeSlot, assets, objects, selectedObjectId]);

  const previewCss = (): string => {
    if (backdrop.mode === 'color') return backdrop.color;
    if (backdrop.mode === 'transparent') return CHECKER_BG;
    if (backdrop.mode === 'image') {
      const img = imageAssets.find((a) => a.id === backdrop.imageAssetId);
      return img ? `center / cover no-repeat url("${img.url}")` : 'var(--af-surface-2)';
    }
    const stops = [...backdrop.gradientStops]
      .sort((a, b) => a.position - b.position)
      .map((s) => `${s.color} ${Math.round(s.position * 100)}%`)
      .join(', ');
    return backdrop.gradientType === 'radial'
      ? `radial-gradient(circle, ${stops})`
      : `linear-gradient(${backdrop.gradientAngle}deg, ${stops})`;
  };

  /** 修改背景视觉参数时同步退出「环境作背景」，否则 StageRig 跳过背景球导致调整看似无反应 */
  const applyBackdropVisual = (patch: Partial<BackdropState>) => {
    patchBackdrop(patch);
    if (showEnvBackground) patchEnvironment({ showAsBackground: false });
  };

  const applyStops = (stops: [string, string], angle?: number) => {
    const sortedPrev = [...backdrop.gradientStops].sort((a, b) => a.position - b.position);
    const ids =
      sortedPrev.length === 2
        ? [sortedPrev[0].id, sortedPrev[1].id]
        : [uid('gs'), uid('gs')];
    applyBackdropVisual({
      mode: 'gradient',
      gradientType: 'linear',
      gradientAngle: angle ?? (backdrop.mode === 'gradient' ? backdrop.gradientAngle : 165),
      gradientStops: [
        { id: ids[0], color: stops[0], position: 0 },
        { id: ids[1], color: stops[1], position: 1 },
      ],
    });
  };

  const getCachedOrSample = async (asset: MediaAsset): Promise<SampledPalette> => {
    if (paletteCacheRef.current?.assetId === asset.id) return paletteCacheRef.current.palette;
    const palette = await samplePaletteFromAsset(asset);
    paletteCacheRef.current = { assetId: asset.id, palette };
    return palette;
  };

  const handleScheme = async (scheme: SchemeId) => {
    if (extracting || !sourceAsset) return;
    setExtracting(true);
    try {
      const palette = await getCachedOrSample(sourceAsset);
      applyStops(buildSchemeStops(palette, scheme));
    } catch (err) {
      toast(err instanceof Error ? err.message : '取色失败，请重试', 'error');
    } finally {
      setExtracting(false);
    }
  };

  const handleGalleryRandom = () => {
    const next = randomGalleryPalette();
    applyStops(next.stops, next.angle);
  };

  const addStop = () => {
    if (backdrop.gradientStops.length >= 6) return;
    const sorted = [...backdrop.gradientStops].sort((a, b) => a.position - b.position);
    // 插入当前最大间隙的中点并取两端混色，列表顺序与渐变顺序保持一致
    let gapIdx = 0;
    let maxGap = -1;
    for (let i = 0; i < sorted.length - 1; i++) {
      const gap = sorted[i + 1].position - sorted[i].position;
      if (gap > maxGap) {
        maxGap = gap;
        gapIdx = i;
      }
    }
    const a = sorted[gapIdx];
    const b = sorted[gapIdx + 1];
    const position =
      a && b
        ? Number(
            (maxGap > 0.005 ? (a.position + b.position) / 2 : clamp(a.position + 0.01, 0, 1)).toFixed(2),
          )
        : 0.5;
    const color = a && b ? mixHex(a.color, b.color, 0.5) : a?.color ?? '#d8ff4a';
    const next: GradientStop[] = [...backdrop.gradientStops, { id: uid('gs'), color, position }];
    next.sort((x, y) => x.position - y.position);
    applyBackdropVisual({ gradientStops: next });
  };

  // 改位置时不重排数组：保持行 DOM 顺序稳定，指针捕获与键盘焦点都不丢失
  const updateStop = (id: string, patch: Partial<GradientStop>) => {
    applyBackdropVisual({
      gradientStops: backdrop.gradientStops.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    });
  };

  const removeStop = (id: string) => {
    if (backdrop.gradientStops.length <= 2) return;
    const idx = backdrop.gradientStops.findIndex((s) => s.id === id);
    applyBackdropVisual({
      gradientStops: backdrop.gradientStops.filter((s) => s.id !== id),
    });
    // 删除按钮随色标卸载，焦点移交到原位置色标的 HEX 输入框（不滚动画布面板）
    requestAnimationFrame(() => {
      const inputs = stopsListRef.current?.querySelectorAll<HTMLElement>('.af-colorfield__hex');
      if (!inputs || inputs.length === 0) return;
      const target = inputs[Math.min(Math.max(idx, 0), inputs.length - 1)];
      target?.focus({ preventScroll: true });
    });
  };

  const handleImportBg = async () => {
    try {
      const imported = await pickAndIngestMedia();
      const img = imported.find((a) => a.kind === 'image');
      if (imported.length > 0) addAssets(imported);
      if (img) {
        applyBackdropVisual({ mode: 'image', imageAssetId: img.id });
        toast(`已设为背景图：${img.name}`, 'success');
      } else if (imported.length > 0) {
        toast('背景仅支持图片文件', 'error');
      }
    } catch (err) {
      toast(`导入失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  };

  const maxStops = backdrop.gradientStops.length >= 6;
  const minStops = backdrop.gradientStops.length <= 2;

  return (
    <Section title="背景" defaultOpen>
      {/* 实时预览条（模糊仅对图片背景生效，与 BackdropDome 一致） */}
      <div
        style={{
          height: 38,
          borderRadius: 'var(--af-radius)',
          border: '1px solid var(--af-line)',
          background: previewCss(),
          marginBottom: 8,
          opacity: backdrop.opacity,
          filter:
            backdrop.mode === 'image' && backdrop.blur > 0
              ? `blur(${Math.min(backdrop.blur, 4)}px)`
              : undefined,
        }}
      />

      <Segmented
        size="sm"
        value={backdrop.mode}
        ariaLabel="背景模式"
        options={MODE_OPTIONS}
        onChange={(mode) => applyBackdropVisual({ mode })}
      />

      <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {backdrop.mode === 'color' && (
          <ColorField
            label="背景颜色"
            value={backdrop.color}
            presets={COLOR_PRESETS}
            onChange={(color) => applyBackdropVisual({ color })}
          />
        )}

        {backdrop.mode === 'gradient' && (
          <>
            <Segmented
              size="sm"
              value={backdrop.gradientType}
              ariaLabel="渐变类型"
              options={GRADIENT_TYPE_OPTIONS}
              onChange={(gradientType) => applyBackdropVisual({ gradientType })}
            />
            <Slider
              label="渐变角度"
              value={backdrop.gradientAngle}
              min={0}
              max={360}
              step={1}
              unit="°"
              disabled={backdrop.gradientType === 'radial'}
              onChange={(gradientAngle) => applyBackdropVisual({ gradientAngle })}
            />
            <div className="af-row" style={{ justifyContent: 'space-between', marginTop: 4 }}>
              <span className="af-label" style={{ fontVariantNumeric: 'tabular-nums' }}>
                色标 ({backdrop.gradientStops.length})
              </span>
              <IconButton
                title={maxStops ? '最多支持 6 个色标' : '添加色标'}
                disabled={maxStops}
                onClick={addStop}
              >
                <Plus size={13} />
              </IconButton>
            </div>
            <div ref={stopsListRef} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {backdrop.gradientStops.map((stop, index) => (
                <div
                  key={stop.id}
                  style={{
                    paddingTop: index > 0 ? 8 : 0,
                    borderTop: index > 0 ? '1px solid var(--af-line)' : undefined,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  <ColorField
                    label={`色标 ${index + 1}`}
                    value={stop.color}
                    presets={[]}
                    onChange={(color) => updateStop(stop.id, { color })}
                    right={
                      <IconButton
                        title={minStops ? '渐变至少保留 2 个色标' : `删除色标 ${index + 1}`}
                        disabled={minStops}
                        onClick={() => removeStop(stop.id)}
                      >
                        <Trash size={12} />
                      </IconButton>
                    }
                  />
                  <Slider
                    label="色标位置"
                    value={stop.position}
                    min={0}
                    max={1}
                    step={0.01}
                    editScale={100}
                    format={(v) => `${Math.round(v * 100)}%`}
                    onChange={(position) => updateStop(stop.id, { position })}
                  />
                </div>
              ))}
            </div>

            {/* 渐变配色：单行三组取色方案 + 随机配色，来源放进 tooltip 不常驻占行 */}
            <div
              role="group"
              aria-label="渐变配色"
              title={
                sourceAsset
                  ? `取色来源：${sourceAsset.name}`
                  : '放入图片素材后可提取主色生成渐变'
              }
              style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 4 }}
            >
              <div
                style={{
                  flex: 1,
                  minWidth: 0,
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                  gap: 4,
                }}
              >
                {SCHEME_OPTIONS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="af-pill"
                    disabled={extracting || !sourceAsset}
                    title={sourceAsset ? item.hint : '请先在样机或素材库放入图片素材'}
                    onClick={() => void handleScheme(item.id)}
                    style={{
                      height: 28,
                      padding: '0 4px',
                      fontSize: 'var(--af-text-xs)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <IconButton
                title="随机配色（低饱和画廊色）"
                disabled={extracting}
                onClick={handleGalleryRandom}
              >
                <Shuffle size={13} />
              </IconButton>
            </div>
          </>
        )}

        {backdrop.mode === 'image' && (
          <>
            {imageAssets.length === 0 ? (
              <div className="af-empty af-empty--row">
                <span className="af-empty__text">素材库暂无图片</span>
              </div>
            ) : (
              <div className="af-grid-3" style={{ gap: 4 }}>
                {imageAssets.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    className={a.id === backdrop.imageAssetId ? 'af-card af-card--selected' : 'af-card'}
                    aria-pressed={a.id === backdrop.imageAssetId}
                    title={a.name}
                    onClick={() => applyBackdropVisual({ imageAssetId: a.id })}
                    style={{
                      cursor: 'pointer',
                      padding: 2,
                      height: 44,
                      overflow: 'hidden',
                      borderRadius: 'var(--af-radius-xs)',
                      gap: 0,
                    }}
                  >
                    <img
                      src={a.url}
                      alt={a.name}
                      style={{ width: '100%', flex: 1, minHeight: 0, objectFit: 'cover', borderRadius: 2 }}
                    />
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              className="af-pill"
              onClick={handleImportBg}
              style={{ alignSelf: 'flex-start', fontSize: 'var(--af-text-xs)', display: 'inline-flex', alignItems: 'center', gap: 4 }}
            >
              <Upload size={12} />
              导入背景图
            </button>
          </>
        )}

        {backdrop.mode === 'transparent' && (
          <div style={{ fontSize: 'var(--af-text-xs)', color: 'var(--af-text-dim)', lineHeight: 1.5 }}>
            仅 PNG / WebP / 透明 WebM 保留透明
          </div>
        )}

        {backdrop.mode !== 'transparent' && (
          <>
            <div
              title={backdrop.mode !== 'image' ? '图片背景支持模糊' : undefined}
              style={{ display: 'flex', flexDirection: 'column' }}
            >
              <Slider
                label="背景模糊"
                value={backdrop.blur}
                min={0}
                max={20}
                step={0.5}
                unit="px"
                disabled={backdrop.mode !== 'image'}
                onChange={(blur) => applyBackdropVisual({ blur })}
              />
            </div>
            <Slider
              label="背景不透明度"
              value={backdrop.opacity}
              min={0}
              max={1}
              step={0.01}
              editScale={100}
              format={(v) => `${Math.round(v * 100)}%`}
              onChange={(opacity) => applyBackdropVisual({ opacity })}
            />
          </>
        )}
      </div>
    </Section>
  );
}
