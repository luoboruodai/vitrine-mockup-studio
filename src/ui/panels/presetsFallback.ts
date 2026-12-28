/**
 * S11 `ui-panels` — 官方预设兜底与动态加载
 *
 * CONTRACTS §1 未给 `src/presets` 分配席位；本模块内置 6 套精选官方预设，
 * 并在运行时优先尝试动态导入 `@/presets`（若主控后续补齐则自动采用）。
 * 使用带 `@vite-ignore` 的动态 import，避免 `new Function` 在 Electron CSP 下被拦截。
 */

import type { ScenePreset } from '@/types/scene';
import { OFFICIAL_STATIC_PRESETS } from './presets/officialStatic';
import { OFFICIAL_ANIMATED_PRESETS } from './presets/officialAnimated';

export const FALLBACK_PRESETS: ScenePreset[] = [
  ...OFFICIAL_STATIC_PRESETS,
  ...OFFICIAL_ANIMATED_PRESETS,
];

interface PresetsModuleShape {
  OFFICIAL_PRESETS?: unknown;
}

function isPresetArray(v: unknown): v is ScenePreset[] {
  return (
    Array.isArray(v) &&
    v.length > 0 &&
    v.every((p) => typeof p === 'object' && p !== null && 'id' in p && 'snapshot' in p)
  );
}

let cached: ScenePreset[] | null = null;

/** 优先尝试动态加载 `@/presets` 的 OFFICIAL_PRESETS，失败则回退内置 6 套 */
export async function loadOfficialPresets(): Promise<ScenePreset[]> {
  if (cached) return cached;
  const candidates = ['/src/presets/index.ts', '../../presets/index.ts', '../../presets'];
  for (const spec of candidates) {
    try {
      const mod = (await import(/* @vite-ignore */ spec)) as PresetsModuleShape;
      if (isPresetArray(mod?.OFFICIAL_PRESETS)) {
        cached = mod.OFFICIAL_PRESETS;
        return cached;
      }
    } catch {
      // 模块尚不存在，尝试下一个候选路径
    }
  }
  cached = FALLBACK_PRESETS;
  return cached;
}
