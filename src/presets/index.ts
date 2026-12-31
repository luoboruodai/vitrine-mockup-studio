/**
 * 官方预设总出口（主控维护）
 *
 * 实际预设数据由 S11 在 `src/ui/panels/presets/` 中编写并随界面一同验收，
 * 此处统一对外暴露 `OFFICIAL_PRESETS`，供侧栏预设页与 CLI / 外部工具复用。
 */

import type { ScenePreset } from '@/types/scene';
import { OFFICIAL_STATIC_PRESETS } from '@/ui/panels/presets/officialStatic';
import { OFFICIAL_ANIMATED_PRESETS } from '@/ui/panels/presets/officialAnimated';

export const OFFICIAL_PRESETS: ScenePreset[] = [
  ...OFFICIAL_STATIC_PRESETS,
  ...OFFICIAL_ANIMATED_PRESETS,
];

export { STUDIO_SCENE_PRESETS } from '@/ui/panels/presets/studioScenes';
export { CHROME_SCENE_PRESETS } from '@/ui/panels/presets/chromeScenes';
export const OFFICIAL_STATIC: ScenePreset[] = OFFICIAL_STATIC_PRESETS;
export const OFFICIAL_ANIMATED: ScenePreset[] = OFFICIAL_ANIMATED_PRESETS;

export function getOfficialPreset(id: string): ScenePreset | undefined {
  return OFFICIAL_PRESETS.find((p) => p.id === id);
}
