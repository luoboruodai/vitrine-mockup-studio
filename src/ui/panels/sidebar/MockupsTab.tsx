/**
 * S11 `ui-panels` — 左侧栏「样机」页：搜索 + 分类筛选 + 2 列卡片网格
 * 交互范式：点击卡片 = 原地切换当前主样机；右上角小 `+` 或 Alt/Shift + 点击 = 显式添加到场景。
 */

import { useMemo } from 'react';
import type React from 'react';
import { Plus, Search, X } from 'lucide-react';
import type { MockupCategory, ModelDefinition } from '@/types/scene';
import { isSetModelId, useSceneStore } from '@/store/sceneStore';
import { CATEGORY_LABELS, listModels } from '@/three/registry';
import { IconButton } from '@/ui/kit';
import { CATEGORY_OPTIONS } from '../constants';

/**
 * 兼容导出：`src/ui/panels/index.ts` 仍再导出此常量。
 * 全仓画布没有监听该 MIME 的 drop 落点，卡片本身不再设置 draggable，避免「拖到画布添加」假承诺。
 */
export const MODEL_DRAG_MIME = 'application/x-vitrine-model';

const ADD_TOOLTIP = '添加到场景（保留现有样机）';

/** 把槽位宽高比（w/h）格式化为易读整数比，例如 3:4、16:9、7:10 */
function formatSlotAspect(aspect: number): string {
  if (!Number.isFinite(aspect) || aspect <= 0) return '自由比例';
  for (let q = 1; q <= 16; q += 1) {
    const p = Math.round(aspect * q);
    if (p < 1 || p > 32) continue;
    if (Math.abs(p / q - aspect) / aspect > 0.01) continue;
    const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
    const g = gcd(p, q);
    return `${p / g}:${q / g}`;
  }
  return aspect >= 1 ? `${Number(aspect.toFixed(2))}:1` : `1:${Number((1 / aspect).toFixed(2))}`;
}

/** 悬停提示中的槽位数量 + 主贴图位比例规格（卡片正文只保留名称） */
function slotSpecLabel(m: ModelDefinition): string {
  if (m.slots.length === 0) return '0 个贴图位 · 场景陈设';
  return `${m.slots.length} 个贴图位 · ${formatSlotAspect(m.slots[0].aspect)}`;
}

/** 型号级几何剪影：每个型号有对应外观特征，仅当前使用中型号用酸柠点缀 */
function ModelGlyph({
  modelId,
  category,
  active,
}: {
  modelId: string;
  category: MockupCategory;
  active: boolean;
}): React.JSX.Element {
  const stroke = 'var(--af-text-dim)';
  const hi = active ? 'var(--af-accent)' : 'var(--af-text-mute)';
  const fillOp = active ? 0.24 : 0.12;
  const common = {
    fill: 'none',
    stroke,
    strokeWidth: 1.4,
    strokeLinejoin: 'round' as const,
    strokeLinecap: 'round' as const,
  };

  let body: React.ReactNode;
  switch (modelId) {
    case 'device-phone-pro':
      body = (
        <>
          <rect x="23" y="4" width="18" height="36" rx="3.5" {...common} />
          <rect x="26" y="8" width="12" height="27" rx="1.5" fill={hi} fillOpacity={fillOp} stroke={hi} strokeWidth="1" />
          <line x1="29" y1="6.5" x2="35" y2="6.5" stroke={stroke} strokeWidth="1.2" />
        </>
      );
      break;
    case 'device-phone-flip':
      body = (
        <>
          <rect x="23" y="4" width="18" height="16" rx="2.5" {...common} />
          <rect x="23" y="23" width="18" height="17" rx="2.5" {...common} />
          <line x1="23" y1="21.5" x2="41" y2="21.5" stroke={hi} strokeWidth="1.8" />
          <rect x="27" y="8" width="7" height="6" rx="1" fill={hi} fillOpacity={fillOp} stroke={hi} strokeWidth="1" />
          <circle cx="37.5" cy="10.5" r="1.3" {...common} strokeWidth="1" />
          <circle cx="37.5" cy="13" r="1.3" {...common} strokeWidth="1" />
        </>
      );
      break;
    case 'device-phone-duo':
      body = (
        <>
          <path d="M13 8 L31 6 L31 38 L13 36 Z" {...common} />
          <path d="M33 6 L51 8 L51 36 L33 38 Z" {...common} />
          <path d="M15 11 L29 9.8 L29 34.5 L15 33 Z" fill={hi} fillOpacity={fillOp} stroke="none" />
          <path d="M35 9.8 L49 11 L49 33 L35 34.5 Z" fill={hi} fillOpacity={fillOp} stroke="none" />
          <line x1="32" y1="6" x2="32" y2="38" stroke={hi} strokeWidth="1.4" />
        </>
      );
      break;
    case 'device-tablet-pro':
      body = (
        <>
          <rect x="13" y="6" width="38" height="29" rx="2.5" {...common} />
          <rect x="17" y="10" width="30" height="21" rx="1" fill={hi} fillOpacity={fillOp} stroke={hi} strokeWidth="1" />
          <path d="M22 38 L42 38" stroke={stroke} strokeWidth="1.4" strokeLinecap="round" />
        </>
      );
      break;
    case 'device-laptop-pro':
      body = (
        <>
          <rect x="16" y="5" width="32" height="23" rx="2" {...common} />
          <rect x="19" y="8" width="26" height="17" rx="0.8" fill={hi} fillOpacity={fillOp} stroke="none" />
          <path d="M10 32 L54 32 L58 37 L6 37 Z" {...common} />
          <line x1="26" y1="34" x2="38" y2="34" stroke={stroke} strokeWidth="1.2" />
        </>
      );
      break;
    case 'device-monitor-studio':
      body = (
        <>
          <rect x="10" y="5" width="44" height="26" rx="2" {...common} />
          <rect x="13" y="8" width="38" height="20" rx="1" fill={hi} fillOpacity={fillOp} stroke="none" />
          <path d="M32 31 L32 37 M22 38 L42 38" {...common} />
        </>
      );
      break;
    case 'device-watch-ultra':
      body = (
        <>
          <path d="M26 3 L38 3 L38 11 L26 11 Z M26 33 L38 33 L38 41 L26 41 Z" {...common} />
          <rect x="21" y="10" width="22" height="24" rx="6" {...common} />
          <rect x="24" y="13" width="16" height="18" rx="4" fill={hi} fillOpacity={fillOp} stroke={hi} strokeWidth="1" />
          <line x1="44" y1="18" x2="46" y2="18" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
        </>
      );
      break;
    case 'device-floating-screens':
      body = (
        <>
          <rect x="6" y="12" width="16" height="22" rx="2" {...common} transform="rotate(-8 14 23)" />
          <rect x="43" y="8" width="16" height="24" rx="2" {...common} transform="rotate(9 51 20)" />
          <rect x="23" y="5" width="18" height="35" rx="3" {...common} fill="var(--af-surface)" />
          <rect x="26" y="9" width="12" height="26" rx="1.5" fill={hi} fillOpacity={fillOp} stroke={hi} strokeWidth="1" />
        </>
      );
      break;
    case 'device-glass-card':
      body = (
        <>
          <rect x="12" y="9" width="22" height="29" rx="3" {...common} transform="rotate(-8 23 23)" />
          <rect x="30" y="9" width="22" height="29" rx="3" {...common} transform="rotate(8 41 23)" />
          <rect x="21" y="6" width="22" height="31" rx="3" {...common} fill="var(--af-surface)" />
          <rect x="25" y="11" width="14" height="20" rx="1.5" fill={hi} fillOpacity={fillOp} stroke={hi} strokeWidth="1" />
        </>
      );
      break;
    case 'print-poster-wall':
      body = (
        <>
          <rect x="10" y="4" width="44" height="36" rx="1.5" {...common} />
          <rect x="20" y="8" width="24" height="29" fill="var(--af-surface)" stroke={stroke} strokeWidth="1.2" />
          <rect x="23" y="11" width="18" height="20" fill={hi} fillOpacity={fillOp} stroke="none" />
          <rect x="18" y="6" width="5" height="3" fill={hi} />
          <rect x="41" y="6" width="5" height="3" fill={hi} />
        </>
      );
      break;
    case 'print-poster-hand':
      body = (
        <>
          <rect x="19" y="3" width="26" height="33" rx="1" {...common} />
          <rect x="22" y="6" width="20" height="26" fill={hi} fillOpacity={fillOp} stroke="none" />
          <path d="M14 41 C15 33 21 30 25 31 M50 41 C49 33 43 30 39 31" {...common} />
        </>
      );
      break;
    case 'print-billboard-street':
      body = (
        <>
          <rect x="5" y="5" width="54" height="30" rx="1.5" {...common} />
          {[10, 23, 36, 49].map((x) => (
            <rect key={x} x={x} y="9" width="9" height="22" fill={hi} fillOpacity={fillOp} stroke={hi} strokeWidth="0.9" />
          ))}
          <line x1="14" y1="35" x2="14" y2="41" stroke={stroke} strokeWidth="1.6" />
          <line x1="50" y1="35" x2="50" y2="41" stroke={stroke} strokeWidth="1.6" />
          <line x1="4" y1="41" x2="60" y2="41" stroke={stroke} strokeWidth="1.2" />
        </>
      );
      break;
    case 'print-book-hardcover':
      body = (
        <>
          <path d="M20 6 L44 6 L48 9 L48 38 L24 38 L20 35 Z" {...common} fill="var(--af-surface)" />
          <line x1="24" y1="6" x2="24" y2="38" stroke={stroke} strokeWidth="1.4" />
          <rect x="28" y="11" width="15" height="22" fill={hi} fillOpacity={fillOp} stroke="none" />
          <line x1="22" y1="27" x2="47" y2="27" stroke={hi} strokeWidth="1.4" />
        </>
      );
      break;
    case 'print-magazine-open':
      body = (
        <>
          <path d="M8 11 L31 7 L32 36 L10 39 Z" {...common} fill="var(--af-surface)" />
          <path d="M32 7 L56 11 L54 39 L32 36 Z" {...common} fill="var(--af-surface)" />
          <path d="M12 15 L28 12 L28.5 31 L13 33 Z" fill={hi} fillOpacity={fillOp} stroke="none" />
          <line x1="32" y1="7" x2="32" y2="36" stroke={hi} strokeWidth="1.3" />
        </>
      );
      break;
    case 'print-business-card':
      body = (
        <>
          <rect x="10" y="18" width="36" height="20" rx="2" {...common} transform="rotate(-6 28 28)" />
          <rect x="16" y="10" width="38" height="23" rx="2" {...common} fill="var(--af-surface)" transform="rotate(4 35 21)" />
          <rect x="20" y="15" width="14" height="11" rx="1" fill={hi} fillOpacity={fillOp} stroke="none" />
        </>
      );
      break;
    case 'print-vinyl-sleeve':
      body = (
        <>
          <circle cx="45" cy="22" r="15" {...common} />
          <circle cx="45" cy="22" r="5" fill={hi} fillOpacity={fillOp} stroke={hi} strokeWidth="1" />
          <rect x="8" y="7" width="32" height="32" rx="1" {...common} fill="var(--af-surface)" />
          <rect x="13" y="12" width="22" height="22" fill={hi} fillOpacity={fillOp} stroke={hi} strokeWidth="1" />
        </>
      );
      break;
    case 'print-gallery-frame':
      body = (
        <>
          <rect x="15" y="3" width="34" height="38" rx="1" {...common} />
          <rect x="19" y="7" width="26" height="30" {...common} strokeWidth="1" />
          <rect x="23" y="11" width="18" height="22" fill={hi} fillOpacity={fillOp} stroke={hi} strokeWidth="1" />
        </>
      );
      break;
    case 'print-hanging-banner':
      body = (
        <>
          <path d="M22 3 L32 6 L42 3" {...common} strokeWidth="1.1" />
          <rect x="15" y="7" width="34" height="31" fill={hi} fillOpacity={fillOp} stroke={stroke} strokeWidth="1.2" />
          <line x1="12" y1="7" x2="52" y2="7" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
          <line x1="12" y1="38" x2="52" y2="38" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
        </>
      );
      break;
    case 'print-tote-bag':
      body = (
        <>
          <path d="M24 16 C24 5 40 5 40 16" {...common} />
          <path d="M16 16 L48 16 L51 40 L13 40 Z" {...common} />
          <rect x="22" y="23" width="20" height="13" rx="1" fill={hi} fillOpacity={fillOp} stroke={hi} strokeWidth="1" />
        </>
      );
      break;
    case 'print-lightbox':
      body = (
        <>
          <path d="M12 11 L12 34 L52 34 L52 11" {...common} />
          <line x1="12" y1="15" x2="16" y2="15" stroke={hi} strokeWidth="1.6" strokeLinecap="round" />
          <line x1="48" y1="15" x2="52" y2="15" stroke={hi} strokeWidth="1.6" strokeLinecap="round" />
          <rect x="16" y="3" width="32" height="29" rx="2.6" {...common} fill="var(--af-surface)" />
          <rect x="20" y="7" width="24" height="21" rx="0.8" fill={hi} fillOpacity={fillOp} stroke={hi} strokeWidth="1" />
          <line x1="22" y1="34" x2="22" y2="39" stroke={stroke} strokeWidth="1.3" />
          <line x1="42" y1="34" x2="42" y2="39" stroke={stroke} strokeWidth="1.3" />
          <line x1="7" y1="39.5" x2="57" y2="39.5" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" />
        </>
      );
      break;
    case 'print-poster-triptych':
      body = (
        <>
          {[4, 24, 44].map((x) => (
            <g key={x}>
              <rect x={x} y="5" width="16" height="30" rx="0.8" {...common} />
              {x === 24 ? (
                <rect x={x + 2.5} y="8" width="11" height="24" fill={hi} fillOpacity={fillOp} stroke={hi} strokeWidth="1" />
              ) : (
                <rect x={x + 2.5} y="8" width="11" height="24" fill="var(--af-surface)" stroke={stroke} strokeWidth="0.9" />
              )}
              <line x1={x + 8} y1="35" x2={x + 8} y2="39.5" stroke={stroke} strokeWidth="1.2" />
              <line x1={x + 4} y1="39.5" x2={x + 12} y2="39.5" stroke={stroke} strokeWidth="1.3" strokeLinecap="round" />
            </g>
          ))}
        </>
      );
      break;
    case 'pack-beverage-can':
      body = (
        <>
          <path d="M22 9 C22 6 42 6 42 9 L43 38 C43 41 21 41 21 38 Z" {...common} />
          <ellipse cx="32" cy="9" rx="10" ry="2.4" {...common} strokeWidth="1.1" />
          <rect x="21.3" y="16" width="21.4" height="15" fill={hi} fillOpacity={fillOp} stroke="none" />
          <line x1="28" y1="9" x2="36" y2="9" stroke={stroke} strokeWidth="1.4" />
        </>
      );
      break;
    case 'pack-serum-pump':
      body = (
        <>
          <path d="M23 17 L41 17 L42 39 C42 41 22 41 22 39 Z" {...common} />
          <rect x="27" y="11" width="10" height="6" rx="1" {...common} />
          <path d="M28 11 L28 6 L42 6 L42 8 L36 8" {...common} />
          <rect x="24.5" y="23" width="15" height="11" fill={hi} fillOpacity={fillOp} stroke="none" />
        </>
      );
      break;
    case 'pack-dropper-bottle':
      body = (
        <>
          <rect x="14" y="15" width="16" height="25" rx="3.5" {...common} />
          <rect x="19" y="10" width="6" height="5" {...common} />
          <path d="M18 10 C18 4 26 4 26 10 Z" {...common} />
          <rect x="16.5" y="22" width="11" height="11" fill={hi} fillOpacity={fillOp} stroke="none" />
          <path d="M35 21 L53 21 L53 40 L35 40 Z" {...common} />
          <rect x="38" y="25" width="12" height="11" fill={hi} fillOpacity={fillOp} stroke="none" />
        </>
      );
      break;
    case 'pack-cream-jar':
      body = (
        <>
          <rect x="17" y="14" width="30" height="8" rx="2" {...common} />
          <rect x="15" y="22" width="34" height="18" rx="4" {...common} />
          <rect x="18" y="27" width="28" height="8" fill={hi} fillOpacity={fillOp} stroke="none" />
        </>
      );
      break;
    case 'pack-cosmetic-tube':
      body = (
        <>
          <path d="M20 5 L44 5 L42 32 L22 32 Z" {...common} />
          <line x1="20" y1="8" x2="44" y2="8" stroke={stroke} strokeWidth="1.1" />
          <rect x="24" y="32" width="16" height="8" rx="1.5" {...common} />
          <path d="M24 14 L40 14 L39 27 L25 27 Z" fill={hi} fillOpacity={fillOp} stroke="none" />
        </>
      );
      break;
    case 'pack-candle-jar':
      body = (
        <>
          <rect x="18" y="11" width="28" height="5" rx="1.5" {...common} />
          <path d="M19 16 L45 16 L44 38 C44 40 20 40 20 38 Z" {...common} />
          <rect x="21.5" y="22" width="21" height="11" rx="1" fill={hi} fillOpacity={fillOp} stroke="none" />
        </>
      );
      break;
    case 'pack-mailer-box':
      body = (
        <>
          <path d="M12 21 L50 21 L54 39 L10 39 Z" {...common} />
          <path d="M12 21 L6 9 L46 9 L50 21" {...common} />
          <line x1="18" y1="26" x2="44" y2="26" stroke={hi} strokeWidth="2" />
        </>
      );
      break;
    case 'pack-pouch-bag':
      body = (
        <>
          <path d="M21 7 L43 7 L46 38 C40 40 24 40 18 38 Z" {...common} />
          <line x1="20" y1="12" x2="44" y2="12" stroke={stroke} strokeWidth="1.2" />
          <rect x="23" y="17" width="18" height="15" rx="1.5" fill={hi} fillOpacity={fillOp} stroke={hi} strokeWidth="1" />
        </>
      );
      break;
    case 'pack-rigid-box':
      body = (
        <>
          <rect x="16" y="21" width="32" height="19" rx="1" {...common} />
          <rect x="13" y="14" width="38" height="8" rx="1" {...common} />
          <rect x="22" y="28" width="20" height="8" fill={hi} fillOpacity={fillOp} stroke="none" />
        </>
      );
      break;
    case 'pack-coffee-pouch':
      body = (
        <>
          <path d="M19 11 L45 11 L46.8 39 L17.2 39 Z" {...common} />
          <path d="M19.5 5.5 L44.5 5.5 L45 11 L19 11 Z" {...common} />
          <line x1="19" y1="8.2" x2="45" y2="8.2" stroke={hi} strokeWidth="1.7" strokeLinecap="round" />
          <path d="M21.2 11 L21.8 39 M42.8 11 L42.2 39" {...common} strokeWidth="1" />
          <rect x="23" y="18" width="18" height="14.5" rx="1" fill={hi} fillOpacity={fillOp} stroke={hi} strokeWidth="1" />
          <circle cx="32" cy="14.4" r="1.35" {...common} strokeWidth="1" />
        </>
      );
      break;
    case 'pack-paper-cup':
      body = (
        <>
          <path d="M19 13 L45 13 L41.2 40 L22.8 40 Z" {...common} />
          <path d="M17 13 L16 8.5 C16 5.5 48 5.5 48 8.5 L47 13 Z" {...common} fill="var(--af-surface)" />
          <line x1="20" y1="10.2" x2="44" y2="10.2" stroke={stroke} strokeWidth="1.1" />
          <path d="M20.3 20 L43.7 20 L41.9 30 L22.1 30 Z" fill={hi} fillOpacity={fillOp} stroke={hi} strokeWidth="1" />
          <path d="M27.5 5.6 C27.5 3.4 36.5 3.4 36.5 5.6" {...common} strokeWidth="1.1" />
        </>
      );
      break;
    case 'pack-perfume-bottle':
      body = (
        <>
          <rect x="20" y="15" width="24" height="24" rx="2.6" {...common} />
          <line x1="20.6" y1="34.5" x2="43.4" y2="34.5" stroke={stroke} strokeWidth="1.1" />
          <rect x="26" y="10" width="12" height="5" rx="0.8" {...common} />
          <rect x="27.5" y="4.5" width="9" height="5.5" rx="0.8" {...common} />
          <path d="M36.5 5.8 L40 5.8 L40 8.2 L36.5 8.2" {...common} strokeWidth="1.1" />
          <rect x="24" y="20" width="16" height="11" rx="0.9" fill={hi} fillOpacity={fillOp} stroke={hi} strokeWidth="1" />
        </>
      );
      break;
    case 'pack-shopping-bag':
      body = (
        <>
          <path d="M21 16 C21 4 38 4 38 16" {...common} strokeWidth="1.3" />
          <path d="M44 14 L53 17.5 L53 40 L44 40 Z" {...common} />
          <line x1="48.5" y1="15.8" x2="48.5" y2="40" {...common} strokeWidth="1" />
          <rect x="11" y="14" width="33" height="26" rx="0.6" {...common} fill="var(--af-surface)" />
          <path d="M21 16 C21 4 38 4 38 16" {...common} strokeWidth="1.5" />
          <circle cx="21" cy="18" r="1.25" {...common} strokeWidth="1" />
          <circle cx="38" cy="18" r="1.25" {...common} strokeWidth="1" />
          <rect x="16" y="23" width="23" height="12" fill={hi} fillOpacity={fillOp} stroke={hi} strokeWidth="1" />
        </>
      );
      break;
    case 'print-magazine-cover':
      body = (
        <>
          <path d="M18 4 L49 4 L49 39 L18 39 Z" {...common} />
          <line x1="46.5" y1="4" x2="46.5" y2="39" {...common} strokeWidth="0.9" />
          <rect x="11" y="4.5" width="8" height="34.5" rx="0.8" {...common} fill="var(--af-surface)" />
          <line x1="15" y1="4.5" x2="15" y2="39" {...common} strokeWidth="1" />
          <path d="M18 4.5 L45.5 7.5 L44.5 39 L18 39 Z" {...common} fill="var(--af-surface)" />
          <path d="M20 7 L41 10.5 L40 35 L20 37 Z" fill={hi} fillOpacity={fillOp} stroke={hi} strokeWidth="1" />
        </>
      );
      break;
    case 'print-table-tent':
      body = (
        <>
          <path d="M25 7 L33 4 L53 36 L47 39 Z" {...common} fill="var(--af-surface)" />
          <path d="M25 7 L33 4 L50 38 L12 38 Z" {...common} fill="var(--af-surface)" />
          <path d="M24 12 L32.5 9.8 L42 32.5 L18.5 32.5 Z" fill={hi} fillOpacity={fillOp} stroke={hi} strokeWidth="1" />
          <line x1="25" y1="7" x2="33" y2="4" stroke={hi} strokeWidth="1.5" strokeLinecap="round" />
          <line x1="9" y1="39.5" x2="55" y2="39.5" {...common} strokeWidth="1.2" />
        </>
      );
      break;
    case 'wear-hoodie-ghost':
      body = (
        <>
          <path
            d="M25 9 C25 2 39 2 39 9 L49 14 L54 30 L48 32 L45 24 L45 40 L19 40 L19 24 L16 32 L10 30 L15 14 Z"
            {...common}
          />
          <path d="M26 9 C27 13 37 13 38 9" {...common} strokeWidth="1.2" />
          <rect x="26" y="18" width="12" height="11" rx="1.5" fill={hi} fillOpacity={fillOp} stroke={hi} strokeWidth="1" />
        </>
      );
      break;
    case 'wear-tee-flat':
      body = (
        <>
          <path
            d="M24 8 L18 11 L11 22 L18 25 L21 21 L21 40 L43 40 L43 21 L46 25 L53 22 L46 11 L40 8 C38 12 26 12 24 8 Z"
            {...common}
          />
          <rect x="26" y="16" width="12" height="12" rx="1" fill={hi} fillOpacity={fillOp} stroke={hi} strokeWidth="1" />
        </>
      );
      break;
    case 'wear-cap':
      body = (
        <>
          <path d="M18 28 C18 13 46 13 46 28 Z" {...common} />
          <path d="M46 28 C53 28 58 31 57 34 C50 34 44 32 40 30" {...common} />
          <line x1="32" y1="15" x2="32" y2="27" stroke={stroke} strokeWidth="1.1" />
          <circle cx="32" cy="14" r="1.5" fill={hi} />
          <rect x="24" y="20" width="10" height="6" rx="1" fill={hi} fillOpacity={fillOp} stroke="none" />
        </>
      );
      break;
    case 'wear-hang-tag':
      body = (
        <>
          <path d="M34 6 L50 12 L50 36 L34 40 Z" {...common} />
          <path d="M16 14 L34 14 L34 39 L16 39 Z" {...common} fill="var(--af-surface)" />
          <circle cx="25" cy="18.5" r="2" {...common} strokeWidth="1.1" />
          <path d="M25 16.5 C25 9 34 4 38 7" {...common} strokeWidth="1.1" />
          <rect x="20" y="24" width="10" height="10" fill={hi} fillOpacity={fillOp} stroke="none" />
        </>
      );
      break;
    case 'set-clay-arch':
      body = (
        <>
          <path d="M12 38 L12 20 A13 13 0 0 1 38 20 L38 38 M18 38 L18 21 A7 7 0 0 1 32 21 L32 38" {...common} />
          <path d="M38 26 A8 8 0 0 1 54 26 L54 38 L44 38 L44 27 A4 4 0 0 0 38 25" {...common} />
          <line x1="6" y1="38" x2="58" y2="38" stroke={hi} strokeWidth="2" strokeLinecap="round" />
        </>
      );
      break;
    case 'set-stone-podium':
      body = (
        <>
          <rect x="8" y="28" width="24" height="11" rx="1" {...common} />
          <rect x="22" y="20" width="24" height="19" rx="1" {...common} fill="var(--af-surface)" />
          <rect x="40" y="12" width="18" height="27" rx="1" {...common} />
          <line x1="22" y1="24" x2="46" y2="24" stroke={hi} strokeWidth="1.4" />
        </>
      );
      break;
    case 'set-dune-stage':
      body = (
        <>
          <path d="M4 32 C14 22 24 36 34 27 C44 18 52 28 60 25 L60 40 L4 40 Z" {...common} />
          <ellipse cx="26" cy="27" rx="9" ry="3" fill={hi} fillOpacity={fillOp} stroke={hi} strokeWidth="1.2" />
          <line x1="4" y1="40" x2="60" y2="40" stroke={stroke} strokeWidth="1.2" />
        </>
      );
      break;
    case 'set-gallery-wall':
      body = (
        <>
          <path d="M32 6 L6 12 L6 39 L32 35 L58 39 L58 12 Z" {...common} />
          <line x1="32" y1="6" x2="32" y2="35" stroke={stroke} strokeWidth="1.2" />
          <rect x="12" y="18" width="14" height="13" fill={hi} fillOpacity={fillOp} stroke={hi} strokeWidth="1" />
          <rect x="38" y="17" width="14" height="13" fill={hi} fillOpacity={fillOp} stroke={hi} strokeWidth="1" />
        </>
      );
      break;
    case 'set-stair-niche':
      body = (
        <>
          <rect x="10" y="4" width="44" height="35" {...common} />
          <path d="M22 26 L22 16 A10 10 0 0 1 42 16 L42 26" fill={hi} fillOpacity={fillOp} stroke={hi} strokeWidth="1.2" />
          <path d="M16 39 L16 34 L48 34 L48 30 L22 30 L22 26" {...common} strokeWidth="1.2" />
        </>
      );
      break;
    case 'device-retro-computer':
      body = (
        <>
          <path d="M18 34.5 L46 34.5 L44.5 38.5 L19.5 38.5 Z" {...common} />
          <rect x="14" y="4.5" width="36" height="30" rx="3.8" {...common} fill="var(--af-surface)" />
          <rect x="18.5" y="7.4" width="27" height="18.6" rx="2.2" {...common} strokeWidth="1.1" />
          <rect x="22" y="9.1" width="20" height="15" rx="1.6" fill={hi} fillOpacity={fillOp} stroke={hi} strokeWidth="1" />
          <line x1="20" y1="30.2" x2="36" y2="30.2" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" />
          <rect x="33.2" y="28.9" width="4.6" height="2.6" rx="0.5" fill={hi} />
          <circle cx="43.4" cy="30.2" r="2.2" {...common} strokeWidth="1.1" />
          <line x1="43.4" y1="30.2" x2="44.3" y2="28.8" stroke={hi} strokeWidth="1.1" strokeLinecap="round" />
          <circle cx="17.6" cy="30.2" r="0.85" fill={hi} />
        </>
      );
      break;
    case 'print-paper-folder':
      body = (
        <>
          <path d="M33 6 L53 8.5 L52 38.5 L33 36 Z" {...common} fill="var(--af-surface)" />
          <path d="M52.6 13.5 L57.2 14.4 L56.9 20 L52.4 19.2 Z" fill={hi} fillOpacity={fillOp} stroke={hi} strokeWidth="1" strokeLinejoin="round" />
          <path d="M35.2 24.5 L49.5 26 L49.3 35.2 L35.2 33.8 Z" fill={hi} fillOpacity={fillOp * 0.5} stroke={stroke} strokeWidth="0.95" strokeLinejoin="round" />
          <path d="M40.6 25.1 C40.9 23.6 43.4 23.8 43.7 25.4" fill="var(--af-surface)" stroke={stroke} strokeWidth="0.85" />
          <line x1="33" y1="6" x2="33" y2="36" stroke={hi} strokeWidth="1.4" />
          <path d="M9 9.5 L33 5.5 L33 36.5 L11 39 Z" {...common} fill="var(--af-surface)" />
          <path d="M13.4 12.8 L29.2 10.1 L29.2 32.4 L14.6 34.5 Z" fill={hi} fillOpacity={fillOp} stroke={hi} strokeWidth="1" strokeLinejoin="round" />
        </>
      );
      break;
    case 'pack-ceramic-mug':
      body = (
        <>
          <path d="M43 17 C53 15 55 21 54 26 C53 31 48 32 43 31" {...common} strokeWidth="1.8" />
          <path d="M21 11 L43 11 L42.6 35 C42.5 39 21.5 39 21.4 35 Z" {...common} fill="var(--af-surface)" />
          <ellipse cx="32" cy="11" rx="11" ry="2.3" {...common} strokeWidth="1.1" />
          <path d="M21.2 12.4 C24 13.2 40 13.2 42.8 12.4" stroke={hi} strokeWidth="1.5" fill="none" />
          <path d="M21.5 18 L42.7 18 L42.5 29 L21.7 29 Z" fill={hi} fillOpacity={fillOp} stroke={hi} strokeWidth="0.95" />
          <line x1="23" y1="36.2" x2="41" y2="36.2" stroke={stroke} strokeWidth="1.1" />
        </>
      );
      break;
    case 'print-street-lightbox':
      body = (
        <>
          <rect x="16.5" y="3" width="31" height="2.6" rx="0.9" {...common} fill="var(--af-surface)" />
          <rect x="18.5" y="6" width="27" height="28" rx="2.2" {...common} fill="var(--af-surface)" />
          <rect x="22" y="9" width="20" height="22" rx="0.8" fill={hi} fillOpacity={fillOp + 0.1} stroke={hi} strokeWidth="1.1" />
          <line x1="43.5" y1="10" x2="43.5" y2="14" stroke={stroke} strokeWidth="1.1" />
          <rect x="29.2" y="34" width="5.6" height="6.5" {...common} fill="var(--af-surface)" />
          <line x1="30.8" y1="35" x2="30.8" y2="39.5" stroke={hi} strokeWidth="0.9" />
          <rect x="18" y="39.5" width="28" height="3" rx="1" {...common} />
          <circle cx="32" cy="21" r="3.2" fill={hi} fillOpacity={0.35} />
        </>
      );
      break;
    case 'pack-skincare-set':
      body = (
        <>
          <path d="M13 4 L51 4 L51 23 L13 23 Z" {...common} fill="var(--af-surface)" />
          <rect x="18" y="7" width="28" height="12" rx="0.8" fill={hi} fillOpacity={fillOp * 0.6} stroke={hi} strokeWidth="0.9" />
          <path d="M18 24 L23 19 L26 19 L26 36 L18 36 Z" {...common} fill="var(--af-surface)" />
          <path d="M22 19 L22 15 L27 15 L27 17 L31 17 L31 18.5" {...common} strokeWidth="1.2" />
          <rect x="20" y="25" width="9" height="7" fill={hi} fillOpacity={fillOp} stroke={hi} strokeWidth="0.8" />
          <rect x="37" y="21" width="8" height="15" rx="1.5" {...common} fill="var(--af-surface)" />
          <rect x="38" y="17" width="6" height="4" {...common} />
          <path d="M39 17 C39 12 43 12 43 17 Z" {...common} fill={hi} fillOpacity={0.4} />
          <rect x="38" y="25" width="6" height="6" fill={hi} fillOpacity={fillOp} stroke="none" />
          <path d="M9 26 L55 26 L55 40 L9 40 Z" {...common} fill="var(--af-surface)" />
          <rect x="23" y="30" width="18" height="6" rx="0.6" fill={hi} fillOpacity={fillOp} stroke={hi} strokeWidth="0.9" />
        </>
      );
      break;
    default:
      body = (
        <>
          {category === 'device' && <rect x="23" y="6" width="18" height="32" rx="3.5" {...common} />}
          {category === 'print' && <rect x="18" y="6" width="28" height="32" rx="1.5" {...common} />}
          {category === 'packaging' && <rect x="22" y="16" width="20" height="24" rx="4" {...common} />}
          {category === 'apparel' && (
            <path d="M24 10 L18 14 L13 24 L19 27 L21 23 L21 38 L43 38 L43 23 L45 27 L51 24 L46 14 L40 10 Z" {...common} />
          )}
          {category === 'set' && <path d="M16 38 L16 22 A16 16 0 0 1 48 22 L48 38" {...common} />}
          <circle cx="32" cy="22" r="5" fill={hi} fillOpacity={fillOp} stroke="none" />
        </>
      );
  }

  return (
    <svg viewBox="0 0 64 44" width="100%" height="100%" aria-hidden>
      {body}
    </svg>
  );
}

export function MockupsTab(): React.JSX.Element {
  const search = useSceneStore((s) => s.mockupSearch);
  const category = useSceneStore((s) => s.mockupCategory);
  const setUI = useSceneStore((s) => s.setUI);
  const addObject = useSceneStore((s) => s.addObject);
  const switchPrimaryMockup = useSceneStore((s) => s.switchPrimaryMockup);
  const objects = useSceneStore((s) => s.objects);
  const selectedObjectId = useSceneStore((s) => s.selectedObjectId);
  const toast = useSceneStore((s) => s.toast);

  const models = useMemo(() => {
    const q = search.trim().toLowerCase();
    const all = category && category !== 'all' ? listModels(category as MockupCategory) : listModels();
    if (!q) return all;
    return all.filter((m) =>
      [m.nameZh, m.name, m.blurb, m.id, CATEGORY_LABELS[m.category], ...m.tags]
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }, [search, category]);

  // 与 store.switchPrimaryMockup 的目标解析严格一致（纯派生，不改 store）：
  // 非 set 主样机目标 = ① 当前选中的非 set 对象 → ② 场景中第一个非 set 对象（选中场景装置或未选中对象时回退首产品）→ ③ 无。
  // 仅当场景确实没有任何非 set 产品时点击才走 addObject 追加；其余点击均为原地切换，不叠加新对象。
  // set 陈设目标 = ① 当前选中的 set 对象 → ② 场景中第一个 set 对象 → ③ 无。
  const activePrimaryTarget =
    objects.find((o) => o.id === selectedObjectId && !isSetModelId(o.modelId)) ??
    objects.find((o) => !isSetModelId(o.modelId)) ??
    null;
  const activeSetTarget =
    objects.find((o) => o.id === selectedObjectId && isSetModelId(o.modelId)) ??
    objects.find((o) => isSetModelId(o.modelId)) ??
    null;

  const isModelActive = (m: ModelDefinition): boolean => {
    if (isSetModelId(m.id)) return activeSetTarget?.modelId === m.id;
    return activePrimaryTarget?.modelId === m.id;
  };

  const handleAdd = (id: string, nameZh: string) => {
    addObject(id);
    toast(`已添加「${nameZh}」到场景，可在「图层」页排版`, 'success');
  };

  const handleCardClick = (e: React.MouseEvent<HTMLButtonElement>, m: ModelDefinition) => {
    if (e.altKey || e.shiftKey) {
      handleAdd(m.id, m.nameZh);
      return;
    }
    switchPrimaryMockup(m.id);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* 搜索框 */}
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
        <Search
          size={14}
          style={{
            position: 'absolute',
            left: 10,
            color: 'var(--af-text-dim)',
            pointerEvents: 'none',
          }}
        />
        <input
          className="af-input"
          value={search}
          placeholder="搜索样机、标签…"
          onChange={(e) => setUI({ mockupSearch: e.target.value })}
          style={{ width: '100%', paddingLeft: 28, paddingRight: search ? 28 : 8 }}
          aria-label="搜索样机"
        />
        {search && (
          <div style={{ position: 'absolute', right: 2 }}>
            <IconButton title="清空搜索" onClick={() => setUI({ mockupSearch: '' })}>
              <X size={13} />
            </IconButton>
          </div>
        )}
      </div>

      {/* 分类筛选 */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {CATEGORY_OPTIONS.map((opt) => {
          const active = (category || 'all') === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              className={active ? 'af-pill af-pill--active' : 'af-pill'}
              onClick={() => setUI({ mockupCategory: opt.value })}
              style={{ fontSize: 'var(--af-text-xs)', padding: '4px 8px' }}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* 2 列卡片网格 */}
      {models.length === 0 ? (
        <div className="af-empty">
          {search ? `没有匹配「${search}」的样机` : '当前分类暂无样机'}
        </div>
      ) : (
        <div className="af-grid-2">
          {models.map((m) => {
            const active = isModelActive(m);
            const setCard = isSetModelId(m.id);
            const actionTip = setCard
              ? activeSetTarget
                ? `点击将当前场景陈设切换为「${m.nameZh}」（不替换主样机）`
                : `点击添加场景陈设「${m.nameZh}」（不替换主样机）`
              : activePrimaryTarget
                ? `点击切换当前主样机为「${m.nameZh}」（原地替换不叠加，保留可迁移贴图与姿态）`
                : `点击添加主样机「${m.nameZh}」到场景`;
            return (
              <div
                key={m.id}
                className={active ? 'af-card af-card--selected' : 'af-card'}
                data-model-id={m.id}
                data-active={active ? 'true' : 'false'}
                style={{ padding: 4, gap: 0, cursor: 'default' }}
              >
                <button
                  type="button"
                  aria-pressed={active}
                  title={`${actionTip}；Alt/Shift + 点击或右上角 + 可添加到场景 · ${slotSpecLabel(m)} · ${CATEGORY_LABELS[m.category]}`}
                  onClick={(e) => handleCardClick(e, m)}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                    width: '100%',
                    minWidth: 0,
                    margin: 0,
                    padding: 0,
                    border: 0,
                    background: 'transparent',
                    color: 'inherit',
                    font: 'inherit',
                    textAlign: 'left',
                    cursor: 'pointer',
                    borderRadius: 'var(--af-radius-sm)',
                  }}
                >
                  <div
                    className="af-card__thumb"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: 8,
                    }}
                  >
                    <ModelGlyph modelId={m.id} category={m.category} active={active} />
                  </div>
                  <div style={{ minWidth: 0, padding: '0 4px 4px' }}>
                    <div className="af-card__title">{m.nameZh}</div>
                  </div>
                </button>
                <button
                  type="button"
                  className="af-icon-btn"
                  title={ADD_TOOLTIP}
                  aria-label={ADD_TOOLTIP}
                  onClick={() => handleAdd(m.id, m.nameZh)}
                  style={{
                    position: 'absolute',
                    top: 8,
                    right: 8,
                    width: 24,
                    height: 24,
                    zIndex: 2,
                    background: 'rgba(12, 12, 14, 0.82)',
                    borderColor: 'var(--af-line)',
                  }}
                >
                  <Plus size={13} strokeWidth={2.2} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
