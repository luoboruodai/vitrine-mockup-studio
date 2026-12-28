/**
 * Vitrine · 范样橱窗 — Electron preload 桥
 *
 * 编译产物：dist-electron/preload.js（CommonJS）
 * 以 contextIsolation: true / nodeIntegration: false / sandbox: false 运行，
 * 仅通过 contextBridge 暴露白名单 API（window.vitrine），渲染层无法直接访问 Node 或 ipcRenderer。
 */

import { contextBridge, ipcRenderer } from 'electron';
import type { IpcRendererEvent } from 'electron';
import {
  IPC_CHANNELS,
  type AppInfo,
  type VitrineBridge,
  type VitrinePlatform,
  type OpenMediaResult,
  type OpenProjectResult,
  type SaveFileOptions,
  type SaveFileResult,
  type SaveFileSilentOptions,
  type SaveFileSilentResult,
} from './types';

function resolvePlatform(): VitrinePlatform {
  switch (process.platform) {
    case 'darwin':
      return 'darwin';
    case 'win32':
      return 'win32';
    default:
      return 'linux';
  }
}

// ───────────────────────── 菜单动作订阅（单例监听 + 多订阅者分发） ─────────────────────────

type MenuActionCallback = (action: string) => void;

const menuSubscribers = new Set<MenuActionCallback>();

function dispatchMenuAction(action: string): void {
  for (const cb of menuSubscribers) {
    try {
      cb(action);
    } catch (error) {
      console.error('[vitrine] 菜单动作回调执行失败：', action, error);
    }
  }
}

ipcRenderer.on(IPC_CHANNELS.menu, (_event: IpcRendererEvent, action: unknown) => {
  if (typeof action === 'string' && action.length > 0) {
    dispatchMenuAction(action);
  }
});

// ───────────────────────── 空格播放 / 暂停（不注册原生菜单加速键，避免吞掉输入框空格） ─────────────────────────
// tsconfig.electron.json 的 lib 仅含 ES2022（无 DOM），这里用最小结构类型描述宿主事件。

interface KeyEventLike {
  readonly key: string;
  readonly metaKey: boolean;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  readonly repeat: boolean;
  readonly target: unknown;
  preventDefault(): void;
}

interface HostWindowLike {
  addEventListener(type: 'keydown', listener: (event: KeyEventLike) => void, options?: boolean): void;
}

function isEditableTarget(target: unknown): boolean {
  if (typeof target !== 'object' || target === null) return false;
  const el = target as {
    tagName?: unknown;
    isContentEditable?: unknown;
    getAttribute?: unknown;
  };
  if (typeof el.tagName === 'string') {
    const tag = el.tagName.toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  }
  if (el.isContentEditable === true) return true;
  if (typeof el.getAttribute === 'function') {
    const value = (el as { getAttribute: (name: string) => unknown }).getAttribute('contenteditable');
    if (typeof value === 'string' && value.toLowerCase() !== 'false') return true;
  }
  return false;
}

const hostWindow = (globalThis as { window?: HostWindowLike }).window;
if (hostWindow && typeof hostWindow.addEventListener === 'function') {
  hostWindow.addEventListener(
    'keydown',
    (event: KeyEventLike) => {
      if (event.key !== ' ' && event.key !== 'Spacebar') return;
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
      if (isEditableTarget(event.target)) return;
      event.preventDefault();
      dispatchMenuAction('toggle-play');
    },
    true,
  );
}

// ───────────────────────── 暴露给渲染层的 VitrineBridge ─────────────────────────

const bridge: VitrineBridge = {
  platform: resolvePlatform(),
  isElectron: true,

  saveFile(opts: SaveFileOptions): Promise<SaveFileResult> {
    return ipcRenderer.invoke(IPC_CHANNELS.saveFile, opts) as Promise<SaveFileResult>;
  },

  openMediaFiles(): Promise<OpenMediaResult> {
    return ipcRenderer.invoke(IPC_CHANNELS.openMedia) as Promise<OpenMediaResult>;
  },

  readFileAsDataUrl(filePath: string): Promise<string> {
    return ipcRenderer.invoke(IPC_CHANNELS.readDataUrl, filePath) as Promise<string>;
  },

  saveProject(json: string, suggestedName: string): Promise<SaveFileResult> {
    return ipcRenderer.invoke(IPC_CHANNELS.saveProject, { json, suggestedName }) as Promise<SaveFileResult>;
  },

  openProject(): Promise<OpenProjectResult> {
    return ipcRenderer.invoke(IPC_CHANNELS.openProject) as Promise<OpenProjectResult>;
  },

  revealInFolder(filePath: string): Promise<void> {
    return ipcRenderer.invoke(IPC_CHANNELS.reveal, filePath) as Promise<void>;
  },

  getAppInfo(): Promise<AppInfo> {
    return ipcRenderer.invoke(IPC_CHANNELS.appInfo) as Promise<AppInfo>;
  },

  onMenuAction(cb: (action: string) => void): () => void {
    if (typeof cb !== 'function') {
      throw new TypeError('onMenuAction 需要传入回调函数');
    }
    menuSubscribers.add(cb);
    return () => {
      menuSubscribers.delete(cb);
    };
  },

  saveFileSilent(opts: SaveFileSilentOptions): Promise<SaveFileSilentResult> {
    return ipcRenderer.invoke(IPC_CHANNELS.saveFileSilent, opts) as Promise<SaveFileSilentResult>;
  },
};

contextBridge.exposeInMainWorld('vitrine', bridge);
