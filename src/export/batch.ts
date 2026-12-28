import type { AspectPresetId, ExportSettings } from '@/types/scene';
import { useSceneStore } from '@/store/sceneStore';
import { exportStill } from './still';
import { exportVideo } from './video';
import { nextAnimationFrame, throwIfAborted, type ExportResult } from './frame';

/** 单个批量导出任务 */
export interface BatchExportItem {
  /** 任务名（用于进度展示与结果对应） */
  name: string;
  /** 导出前执行的状态切换（如 setAspect / 切机位 / 改文案） */
  apply: () => void;
  /** 该任务使用的导出参数 */
  settings: ExportSettings;
}

/** 单个批量导出任务的结果 */
export interface BatchExportOutcome {
  name: string;
  ok: boolean;
  result?: ExportResult;
  /** 失败时的中文可读错误信息 */
  error?: string;
}

/** 社媒平台尺寸预设 */
export interface SocialSizePreset {
  id: string;
  /** 中文展示名 */
  name: string;
  /** 适用平台说明 */
  platforms: string;
  aspect: Exclude<AspectPresetId, 'auto'>;
  /** 推荐导出长边（像素） */
  longEdge: number;
}

/**
 * 社媒一键出全套尺寸预设。
 * 覆盖横版封面、方形信息流、竖屏短视频、小红书 / Instagram 竖版。
 */
export const SOCIAL_SIZE_PRESETS: readonly SocialSizePreset[] = [
  {
    id: 'landscape-16-9',
    name: '横版 16:9',
    platforms: 'B站 / YouTube / 公众号头图',
    aspect: '16:9',
    longEdge: 1920,
  },
  {
    id: 'square-1-1',
    name: '方形 1:1',
    platforms: '微博 / Instagram / 商品主图',
    aspect: '1:1',
    longEdge: 1600,
  },
  {
    id: 'vertical-9-16',
    name: '竖屏 9:16',
    platforms: '抖音 / Reels / 视频号',
    aspect: '9:16',
    longEdge: 1920,
  },
  {
    id: 'portrait-4-5',
    name: '竖版 4:5',
    platforms: 'Instagram 信息流 / 小红书',
    aspect: '4:5',
    longEdge: 1600,
  },
  {
    id: 'portrait-3-4',
    name: '经典 3:4',
    platforms: '小红书图文 / 杂志内页',
    aspect: '3:4',
    longEdge: 1600,
  },
] as const;

function toErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  return String(err);
}

/**
 * 串行执行批量导出任务。
 *
 * - 每项执行 `apply()` 后等待两帧重绘，确保 3D 画布已按新画幅/状态完成布局与渲染
 * - 单项失败不会中断整批，结果与错误信息一并返回；`AbortSignal` 取消则立即抛出
 * - `onProgress(progress, currentName)` 汇报整体进度（0..1）
 */
export async function exportBatch(
  items: BatchExportItem[],
  onProgress?: (progress: number, currentName?: string) => void,
  signal?: AbortSignal,
): Promise<BatchExportOutcome[]> {
  const outcomes: BatchExportOutcome[] = [];
  if (!items.length) {
    onProgress?.(1);
    return outcomes;
  }

  const span = 1 / items.length;
  onProgress?.(0, items[0].name);
  useSceneStore.getState().setExporting(true, 0);

  try {
    for (let i = 0; i < items.length; i++) {
      throwIfAborted(signal);
      const item = items[i];

      try {
        item.apply();
        // 等待两帧，让 React 提交画幅变更、Three.js 完成 renderer.setSize
        await nextAnimationFrame();
        await nextAnimationFrame();
        throwIfAborted(signal);

        const reportInner = (p: number): void => {
          const overall = Math.min(1, (i + Math.min(1, Math.max(0, p))) * span);
          onProgress?.(overall, item.name);
          useSceneStore.getState().setExporting(true, overall);
        };

        const result =
          item.settings.kind === 'video'
            ? await exportVideo(item.settings, reportInner, signal)
            : await exportStill(item.settings);

        outcomes.push({ name: item.name, ok: true, result });
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') throw err;
        outcomes.push({ name: item.name, ok: false, error: toErrorMessage(err) });
      }

      const overall = Math.min(1, (i + 1) * span);
      onProgress?.(overall, item.name);
      useSceneStore.getState().setExporting(true, overall);
    }

    onProgress?.(1);
    return outcomes;
  } finally {
    useSceneStore.getState().setExporting(false);
  }
}

/**
 * 一键导出全套社媒尺寸。
 *
 * 自动按 `presets`（默认 `SOCIAL_SIZE_PRESETS` 全部）切换画幅并逐项导出，
 * 文件名追加画幅后缀（如 `vitrine-mockup-9x16.png`）；结束后恢复用户原本的画幅设置。
 */
export async function exportSocialSizes(
  baseSettings: ExportSettings,
  options?: {
    presets?: readonly SocialSizePreset[];
    onProgress?: (progress: number, currentName?: string) => void;
    signal?: AbortSignal;
  },
): Promise<BatchExportOutcome[]> {
  const presets = options?.presets ?? SOCIAL_SIZE_PRESETS;
  const previousAspect = useSceneStore.getState().aspect;
  const baseName = baseSettings.fileName || 'artfan-mockup';

  const items: BatchExportItem[] = presets.map((preset) => {
    const suffix = preset.aspect.replace(':', 'x');
    return {
      name: preset.name,
      apply: () => {
        useSceneStore.getState().setAspect(preset.aspect);
      },
      settings: {
        ...baseSettings,
        longEdge: Math.min(baseSettings.longEdge || preset.longEdge, preset.longEdge),
        fileName: `${baseName}-${suffix}`,
      },
    };
  });

  try {
    return await exportBatch(items, options?.onProgress, options?.signal);
  } finally {
    useSceneStore.getState().setAspect(previousAspect);
  }
}
