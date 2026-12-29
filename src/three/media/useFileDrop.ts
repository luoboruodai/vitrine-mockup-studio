/**
 * S08 media-mapping · 窗口级文件拖放 Hook
 *
 * 监听 window 的 dragenter / dragover / dragleave / drop：
 * - 阻止浏览器默认的「打开文件并离开当前页面」行为；
 * - 用计数器 + relatedTarget 双重判定处理子元素进出抖动，避免拖放蒙层闪烁或卡住；
 * - 仅在拖入内容包含文件（dataTransfer.types 含 'Files'）时激活蒙层，忽略内部模型卡片拖拽；
 * - 支持按 Esc 取消当前拖拽贴图（素材仍入库），并在连续 3 秒无 dragover 事件时通过看门狗自动复位；
 * - 每次原生 drop 创建独立的 FileDropSession：在异步解码前同步执行 onDropStart 固化投放意图，
 *   解码完成后连同该会话一起传给 onAssets；Esc / session.cancel() 只写本会话标记，并发会话互不消费；
 * - 组件卸载后自动忽略尚未完成的异步导入，不触发 setState / 回调。
 */

import { useEffect, useRef, useState } from 'react';
import type { MediaAsset } from '@/types/scene';
import { useSceneStore } from '@/store/sceneStore';
import { detectMediaKind, ingestFile, isSupportedMediaFile } from './ingest';

const WATCHDOG_TIMEOUT_MS = 3000;

let nextDropSessionId = 1;

/** 单次原生 drop 对应的导入会话（生命周期：onDrop 创建 → 解码 → onAssets 回调后释放） */
export interface FileDropSession<TIntent = unknown> {
  /** 会话唯一 id（全局单调递增，不复用） */
  readonly id: number;
  /** 松手瞬间首个受支持文件的媒体类型（按 MIME / 扩展名同步推断） */
  readonly kind: MediaAsset['kind'] | null;
  /** 松手瞬间捕获的受支持文件快照 */
  readonly files: readonly File[];
  /** 本会话独立的取消标记；只影响当前会话，不与其他并发会话共享 */
  cancelled: boolean;
  /** onDropStart 同步返回值（调用方在此绑定 DropTargetPlan 等投放意图） */
  intent?: TIntent;
  /** 仅取消当前会话的贴图意图（素材仍会进入素材库） */
  cancel: () => void;
}

export interface UseFileDropOptions<TIntent = unknown> {
  /** 原生 drop 同步阶段触发；返回值绑定到本次会话，并在 onAssets 第二参数带回 */
  onDropStart?: (session: FileDropSession<TIntent>, event: DragEvent) => TIntent | void;
}

function dragEventHasFiles(e: DragEvent): boolean {
  const types = e.dataTransfer?.types;
  if (!types) return false;
  // 应用内模型卡片拖拽使用自定义 MIME（application/x-vitrine-model）与 text/plain，不含 'Files'
  return Array.from(types).includes('Files');
}

/**
 * 拖拽文件到窗口任意位置即可导入素材。
 *
 * @param onAssets 导入完成后的回调（仅在实际成功导入 ≥1 个素材时触发；第二参数为本次 drop 的独立会话）
 * @param options 可选回调：onDropStart 在原生 drop 同步阶段、解码开始前执行
 * @returns `{ dragging }`：是否有文件正悬停在窗口上，供 UI 显示拖放蒙层
 */
export function useFileDrop<TIntent = unknown>(
  onAssets: (assets: MediaAsset[], session: FileDropSession<TIntent>) => void,
  options?: UseFileDropOptions<TIntent>,
): { dragging: boolean } {
  const [dragging, setDragging] = useState(false);
  const depthRef = useRef(0);
  const onAssetsRef = useRef(onAssets);
  const onDropStart = options?.onDropStart;
  const onDropStartRef = useRef(onDropStart);
  const mountedRef = useRef(true);

  useEffect(() => {
    onAssetsRef.current = onAssets;
    onDropStartRef.current = onDropStart;
  }, [onAssets, onDropStart]);

  useEffect(() => {
    mountedRef.current = true;
    let watchdogTimer: ReturnType<typeof setTimeout> | null = null;
    // 松手前的拖拽手势状态（仅属于当前一次连续拖入）；drop 后立即拷贝进独立 session 并清零
    let gestureActive = false;
    let gestureCancelled = false;

    const clearWatchdog = (): void => {
      if (watchdogTimer !== null) {
        clearTimeout(watchdogTimer);
        watchdogTimer = null;
      }
    };

    const resetUi = (): void => {
      clearWatchdog();
      depthRef.current = 0;
      if (mountedRef.current) setDragging(false);
    };

    const endGesture = (): void => {
      gestureActive = false;
      gestureCancelled = false;
      resetUi();
    };

    const armWatchdog = (): void => {
      clearWatchdog();
      watchdogTimer = setTimeout(() => {
        watchdogTimer = null;
        endGesture();
      }, WATCHDOG_TIMEOUT_MS);
    };

    const onDragEnter = (e: DragEvent): void => {
      if (!dragEventHasFiles(e)) return;
      e.preventDefault();
      if (!gestureActive) {
        // 全新一次拖入手势：确保上一次 Esc 标记不会残留到本次
        gestureActive = true;
        gestureCancelled = false;
        depthRef.current = 0;
      }
      depthRef.current += 1;
      // Esc 已取消的手势保持蒙层隐藏，避免「蒙层预告贴图、松手却只入库」不一致
      if (!gestureCancelled && mountedRef.current) setDragging(true);
      armWatchdog();
    };

    const onDragOver = (e: DragEvent): void => {
      if (!dragEventHasFiles(e)) return;
      // 必须 preventDefault，浏览器才允许 drop 且不会导航打开文件
      e.preventDefault();
      if (!gestureActive) {
        gestureActive = true;
        gestureCancelled = false;
      }
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = gestureCancelled ? 'none' : 'copy';
      }
      armWatchdog();
    };

    const onDragLeave = (e: DragEvent): void => {
      if (depthRef.current === 0 && !gestureActive) return;
      e.preventDefault();
      // 拖出整个窗口时 relatedTarget 为 null（部分浏览器此时 dataTransfer.types 为空），直接结束本次手势
      if (e.relatedTarget === null) {
        endGesture();
        return;
      }
      depthRef.current = Math.max(0, depthRef.current - 1);
      if (depthRef.current === 0 && mountedRef.current) {
        setDragging(false);
      }
    };

    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      // 仅取消仍在窗口内未松手的拖拽手势；已 drop 进入解码的其它会话不受影响
      if (gestureActive || depthRef.current > 0) {
        gestureCancelled = true;
      }
      clearWatchdog();
      depthRef.current = 0;
      if (mountedRef.current) setDragging(false);
      if (gestureCancelled) {
        // 若浏览器因 Esc 直接终止系统拖拽而不发 drop/dragend，3s 后自动清理标记防残留
        armWatchdog();
      }
    };

    const onDrop = (e: DragEvent): void => {
      // 无条件阻止默认行为，防止浏览器直接打开/下载拖入的文件
      e.preventDefault();
      const files = Array.from(e.dataTransfer?.files ?? []);
      // 松手瞬间读取并固化本次手势的 Esc 取消标记，随后立即清理手势态供下一次拖入使用
      const sessionCancelled = gestureCancelled;
      endGesture();

      if (files.length === 0) return;

      const supported = files.filter(isSupportedMediaFile);
      const skipped = files.length - supported.length;
      if (skipped > 0) {
        useSceneStore.getState().toast(`已跳过 ${skipped} 个不支持的文件（仅支持图片与视频）`, 'error');
      }
      if (supported.length === 0) return;

      const session: FileDropSession<TIntent> = {
        id: nextDropSessionId++,
        kind: detectMediaKind(supported[0].name, supported[0].type) ?? null,
        files: supported,
        cancelled: sessionCancelled,
        cancel: () => {
          session.cancelled = true;
        },
      };

      // 关键时序：在任何 await 解码之前同步采集/绑定本次会话的投放意图
      if (onDropStartRef.current) {
        try {
          const intent = onDropStartRef.current(session, e);
          if (intent !== undefined) session.intent = intent;
        } catch (err) {
          console.warn('[media/useFileDrop] onDropStart 回调失败：', err);
        }
      }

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
          onAssetsRef.current(assets, session);
        }
      })();
    };

    const onDragEnd = (): void => endGesture();
    const onWindowBlur = (): void => endGesture();

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    window.addEventListener('dragend', onDragEnd);
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('keydown', onKeyDown, true);

    return () => {
      mountedRef.current = false;
      endGesture();
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('dragend', onDragEnd);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, []);

  return { dragging };
}
