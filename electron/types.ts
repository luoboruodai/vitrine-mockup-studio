/**
 * Vitrine · 范样橱窗 — Electron 主进程 / preload 共享 IPC 类型
 *
 * 说明：`tsconfig.electron.json` 的 `rootDir` 为 `electron`，因此此处独立声明与
 * `src/types/scene.ts` 中 `SaveFileOptions` / `VitrineBridge` 结构完全一致的类型，
 * 避免跨 rootDir 引用。若渲染层契约变更，需同步更新本文件。
 */

/** Vitrine 工程文件标准扩展名 */
export const PROJECT_EXT = '.vitrine.json';
/** 旧版工程文件扩展名（仅用于向后兼容读取） */
export const LEGACY_PROJECT_EXT = '.artfan.json';

export type VitrinePlatform = 'darwin' | 'win32' | 'linux';

export interface SaveFileFilter {
  name: string;
  extensions: string[];
}

/** 与 `src/types/scene.ts` 的 `SaveFileOptions` 对齐 */
export interface SaveFileOptions {
  defaultPath: string;
  filters: SaveFileFilter[];
  /** base64（也兼容 data: URL 与 Uint8Array 经 IPC 结构化克隆传入） */
  dataBase64: string;
}

export interface SaveFileResult {
  canceled: boolean;
  filePath?: string;
}

export interface OpenedMediaFile {
  name: string;
  path: string;
  size: number;
}

export interface OpenMediaResult {
  canceled: boolean;
  files: OpenedMediaFile[];
}

export interface SaveProjectPayload {
  json: string;
  suggestedName: string;
}

export interface OpenProjectResult {
  canceled: boolean;
  filePath?: string;
  json?: string;
}

export interface AppInfo {
  version: string;
  platform: string;
  arch: string;
}

/** 静默写盘（不弹对话框），供 CLI 批量导出使用 */
export interface SaveFileSilentOptions {
  filePath: string;
  dataBase64: string;
}

export interface SaveFileSilentResult {
  filePath: string;
  bytesWritten: number;
}

/** 菜单 / 快捷键发往渲染层的动作 ID */
export type MenuActionId =
  | 'open-project'
  | 'save-project'
  | 'export'
  | 'toggle-hud'
  | 'toggle-play'
  | 'undo'
  | 'redo'
  | 'open-help';

/** 与 `src/types/scene.ts` 的 `VitrineBridge` 严格对齐，并扩展菜单订阅与静默保存（挂载于 window.vitrine） */
export interface VitrineBridge {
  platform: VitrinePlatform;
  isElectron: true;
  saveFile(opts: SaveFileOptions): Promise<SaveFileResult>;
  openMediaFiles(): Promise<OpenMediaResult>;
  readFileAsDataUrl(filePath: string): Promise<string>;
  saveProject(json: string, suggestedName: string): Promise<SaveFileResult>;
  openProject(): Promise<OpenProjectResult>;
  revealInFolder(filePath: string): Promise<void>;
  getAppInfo(): Promise<AppInfo>;
  /** 订阅主进程菜单动作，返回取消订阅函数 */
  onMenuAction(cb: (action: string) => void): () => void;
  /** 不弹保存框直接写盘（CLI 批量导出用） */
  saveFileSilent(opts: SaveFileSilentOptions): Promise<SaveFileSilentResult>;
}

export const IPC_CHANNELS = {
  saveFile: 'vitrine:save-file',
  openMedia: 'vitrine:open-media',
  readDataUrl: 'vitrine:read-data-url',
  saveProject: 'vitrine:save-project',
  openProject: 'vitrine:open-project',
  reveal: 'vitrine:reveal',
  appInfo: 'vitrine:app-info',
  saveFileSilent: 'vitrine:save-file-silent',
  menu: 'vitrine:menu',
} as const;

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS];
