/**
 * 应用根组件（主控维护）
 *
 * 布局：全屏 3D 画布 + 悬浮 HUD（顶栏 / 左右侧栏 / 底部时间轴）+ 全局弹层。
 * 快捷键分工：
 *   - 空格 / H / Delete / Cmd+E / Cmd+Shift+H / Cmd+/ 由 S11 `useGlobalShortcuts` 处理；
 *   - Cmd/Ctrl+O、Cmd/Ctrl+S、Cmd/Ctrl+Z、Shift+Cmd/Ctrl+Z 在 Electron 下由原生菜单
 *     经 `onMenuAction` 派发，纯浏览器预览时由本组件兜底监听。
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type React from 'react';
import { SceneCanvas } from '@/three/stage';
import { ASPECT_RATIOS } from '@/export/sizing';
import {
  TopBar,
  LeftSidebar,
  RightInspector,
  TimelineDock,
  TextOverlayLayer,
  ExportDialog,
  HelpModal,
  DropOverlay,
  openHelpModal,
} from '@/ui/panels';
import { isEditableTarget } from '@/ui/panels/hooks';
import { ToastHost } from '@/ui/kit';
import { useSceneStore } from '@/store/sceneStore';
import { undo, redo } from '@/store/history';
import { openProject, saveProject } from '@/store/projectIO';

function dispatchMenuAction(action: string): void {
  const st = useSceneStore.getState();
  if (st.exporting && action !== 'export') return;
  switch (action) {
    case 'open-project':
      void openProject();
      break;
    case 'save-project':
      void saveProject();
      break;
    case 'export':
      st.setUI({ exportDialogOpen: true });
      break;
    case 'toggle-hud':
      st.setUI({ hudHidden: !st.hudHidden });
      break;
    case 'toggle-play':
      st.setPlaying(!st.timeline.playing);
      break;
    case 'undo':
      if (!undo()) st.toast('没有可撤销的操作');
      break;
    case 'redo':
      if (!redo()) st.toast('没有可重做的操作');
      break;
    case 'open-help':
      openHelpModal();
      break;
    default:
      console.warn(`[vitrine] 未知菜单动作：${action}`);
  }
}

export function App(): React.JSX.Element {
  const bridge = typeof window !== 'undefined' ? window.vitrine : undefined;
  const isCli =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('cli') === '1';
  const aspect = useSceneStore((s) => s.aspect);

  const workspace = useRef<HTMLDivElement>(null);
  const left = useSceneStore(s => s.sidebarOpen);
  const right = useSceneStore(s => s.inspectorOpen);
  const expanded = useSceneStore(s => s.timelineExpanded);
  const hidePanels = useSceneStore(s => s.hudHidden) || isCli;
  const [windowRatio, setWindowRatio] = useState(() => window.innerWidth / window.innerHeight);

  // 预览与文字一起缩放，收起侧栏或时间轴不会改变作品比例。
  useLayoutEffect(() => {
    const host = workspace.current;
    if (!host || isCli) return;
    const bar = document.querySelector<HTMLElement>('.af-timeline-layer');
    const measure = () => {
      setWindowRatio(window.innerWidth / Math.max(window.innerHeight, 1));
      const height = expanded && !hidePanels && bar ? bar.offsetHeight : 0;
      host.style.setProperty('--timeline-reserve', `${height}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    if (bar) observer.observe(bar);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [expanded, hidePanels, isCli]);
  const ratio = aspect === 'auto' ? windowRatio : ASPECT_RATIOS[aspect];
  const stageStyle = { '--stage-ratio': String(ratio || windowRatio) } as React.CSSProperties;

  // Electron 原生菜单动作派发
  useEffect(() => {
    if (isCli || !bridge?.onMenuAction) return;
    return bridge.onMenuAction(dispatchMenuAction);
  }, [bridge, isCli]);

  // 浏览器预览兜底：工程存取与撤销重做（输入框内不拦截，让浏览器原生撤销生效）
  useEffect(() => {
    if (isCli || bridge?.isElectron) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const key = e.key.toLowerCase();
      if (key === 'o' && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        void openProject();
        return;
      }
      if (key === 's' && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        void saveProject();
        return;
      }
      if (key === 'z' && !e.altKey && !isEditableTarget(e.target)) {
        e.preventDefault();
        dispatchMenuAction(e.shiftKey ? 'redo' : 'undo');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [bridge, isCli]);

  return (
    <div
      className="af-shell"
      data-electron={bridge?.isElectron ? 'true' : 'false'}
      data-platform={bridge?.platform ?? 'web'}
      data-cli={isCli ? 'true' : 'false'}
    >
      <div className="af-shell__canvas" ref={workspace} data-editing={!hidePanels}
        data-left={left} data-right={right}>
        {/* 画幅框：把 3D 画布与文字层锁进 store.aspect，保证预览即导出构图、导出零拉伸 */}
        <div className="af-shell__stage" style={stageStyle}>
          <SceneCanvas />
          {!isCli && (
            <div className="af-shell__overlay">
              <TextOverlayLayer />
            </div>
          )}
        </div>
      </div>

      {!isCli && (
        <>
          <TopBar />
          <LeftSidebar />
          <RightInspector />
          <TimelineDock />
          <DropOverlay />
          <ExportDialog />
          <HelpModal />
          <ToastHost />
        </>
      )}
    </div>
  );
}

export default App;
