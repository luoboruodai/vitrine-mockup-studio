/**
 * S08 media-mapping · 窗口级文件拖放 Hook
 *
 * 监听 window 的 dragenter / dragover / dragleave / drop：
 * - 阻止浏览器默认的「打开文件并离开当前页面」行为；
 * - 用计数器 + relatedTarget 双重判定处理子元素进出抖动，避免拖放蒙层闪烁或卡住；
 * - 仅在拖入内容包含文件（dataTransfer.types 含 'Files'）时激活蒙层，忽略内部模型卡片拖拽；
 * - 支持按 Esc 取消当前拖拽态，并在连续 3 秒无 dragover 事件时通过看门狗自动复位；
 * - 解析 dataTransfer.files，逐个导入为 MediaAsset 后通过 onAssets 回调抛出；
 * - 组件卸载后自动忽略尚未完成的异步导入，不触发 setState / 回调。
 */

import { useEffect, useRef, useState } from 'react';
import type { MediaAsset } from '@/types/scene';
import { useSceneStore } from '@/store/sceneStore';
import { ingestFile, isSupportedMediaFile } from './ingest';

const WATCHDOG_TIMEOUT_MS = 3000;

function dragEventHasFiles(e: DragEvent): boolean {
  const types = e.dataTransfer?.types;
  if (!types) return false;
  // 应用内模型卡片拖拽使用自定义 MIME（application/x-vitrine-model）与 text/plain，不含 'Files'
  return Array.from(types).includes('Files');
}

/**
 * 拖拽文件到窗口任意位置即可导入素材。
 *
 * @param onAssets 导入完成后的回调（仅在实际成功导入 ≥1 个素材时触发）
 * @returns `{ dragging }`：是否有文件正悬停在窗口上，供 UI 显示拖放蒙层
 */
export function useFileDrop(onAssets: (assets: MediaAsset[]) => void): { dragging: boolean } {
  const [dragging, setDragging] = useState(false);
  const depthRef = useRef(0);
  const onAssetsRef = useRef(onAssets);
  const mountedRef = useRef(true);

  useEffect(() => {
    onAssetsRef.current = onAssets;
  }, [onAssets]);

  useEffect(() => {
    mountedRef.current = true;
    let watchdogTimer: ReturnType<typeof setTimeout> | null = null;

    const clearWatchdog = (): void => {
      if (watchdogTimer !== null) {
        clearTimeout(watchdogTimer);
        watchdogTimer = null;
      }
    };

    const reset = (): void => {
      clearWatchdog();
      depthRef.current = 0;
      if (mountedRef.current) setDragging(false);
    };

    const armWatchdog = (): void => {
      clearWatchdog();
      watchdogTimer = setTimeout(() => {
        watchdogTimer = null;
        reset();
      }, WATCHDOG_TIMEOUT_MS);
    };

    const onDragEnter = (e: DragEvent): void => {
      if (!dragEventHasFiles(e)) return;
      e.preventDefault();
      depthRef.current += 1;
      if (depthRef.current === 1 && mountedRef.current) {
        setDragging(true);
      }
      armWatchdog();
    };

    const onDragOver = (e: DragEvent): void => {
      if (!dragEventHasFiles(e)) return;
      // 必须 preventDefault，浏览器才允许 drop 且不会导航打开文件
      e.preventDefault();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'copy';
      }
      armWatchdog();
    };

    const onDragLeave = (e: DragEvent): void => {
      if (depthRef.current === 0) return;
      e.preventDefault();
      // 拖出整个窗口时 relatedTarget 为 null（部分浏览器此时 dataTransfer.types 为空），直接复位
      if (e.relatedTarget === null) {
        reset();
        return;
      }
      depthRef.current = Math.max(0, depthRef.current - 1);
      if (depthRef.current === 0 && mountedRef.current) {
        setDragging(false);
      }
    };

    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        reset();
      }
    };

    const onDrop = (e: DragEvent): void => {
      // 无条件阻止默认行为，防止浏览器直接打开/下载拖入的文件
      e.preventDefault();
      reset();

      const files = Array.from(e.dataTransfer?.files ?? []);
      if (files.length === 0) return;

      const supported = files.filter(isSupportedMediaFile);
      const skipped = files.length - supported.length;
      if (skipped > 0) {
        useSceneStore.getState().toast(`已跳过 ${skipped} 个不支持的文件（仅支持图片与视频）`, 'error');
      }
      if (supported.length === 0) return;

      void (async () => {
        const assets: MediaAsset[] = [];
        let failed = 0;
        for (const file of supported) {
          if (!mountedRef.current) return;
          try {
            assets.push(await ingestFile(file));
          } catch (err) {
            failed += 1;
            console.warn(`[media/useFileDrop] 导入失败：${file.name}`, err);
          }
        }
        if (!mountedRef.current) return;
        if (failed > 0) {
          useSceneStore.getState().toast(`${failed} 个素材导入失败`, 'error');
        }
        if (assets.length > 0) {
          onAssetsRef.current(assets);
        }
      })();
    };

    const onDragEnd = (): void => reset();
    const onWindowBlur = (): void => reset();

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    window.addEventListener('dragend', onDragEnd);
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('keydown', onKeyDown);

    return () => {
      mountedRef.current = false;
      clearWatchdog();
      depthRef.current = 0;
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('dragend', onDragEnd);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  return { dragging };
}
