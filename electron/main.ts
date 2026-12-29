/**
 * Vitrine · 范样橱窗 — Electron 主进程
 *
 * 编译产物：dist-electron/main.js（CommonJS，见 tsconfig.electron.json）
 * 职责：窗口与标题栏定制、WebGL 性能开关、单实例锁、中文应用菜单与快捷键、
 *       以及 CONTRACTS §3.8 定义的全部 IPC handler（另加 CLI 静默写盘与自动退出）。
 */

import { app, BrowserWindow, dialog, ipcMain, Menu, screen, shell } from 'electron';
import type {
  BrowserWindowConstructorOptions,
  MenuItemConstructorOptions,
  Rectangle,
} from 'electron';
import { promises as fs, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  IPC_CHANNELS,
  LEGACY_PROJECT_EXT,
  PROJECT_EXT,
  type AppInfo,
  type MenuActionId,
  type OpenedMediaFile,
  type OpenMediaResult,
  type OpenProjectResult,
  type SaveFileFilter,
  type SaveFileResult,
  type SaveFileSilentResult,
} from './types';

// ───────────────────────── 常量 ─────────────────────────

const APP_NAME = 'Vitrine';
const APP_DISPLAY_NAME = 'Vitrine · 范样橱窗';
const BG_COLOR = '#0c0c0e';
const TITLEBAR_SYMBOL_COLOR = '#f2efe9';
const TITLEBAR_OVERLAY_HEIGHT = 36;

const MEDIA_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'avif', 'mp4', 'webm', 'mov'] as const;
const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'avif'] as const;
const VIDEO_EXTENSIONS = ['mp4', 'webm', 'mov'] as const;

/** 每次解码的 base64 字符数（必须是 4 的倍数），3 MiB 字符 ≈ 2.25 MiB 二进制 */
const BASE64_CHARS_PER_CHUNK = 4 * 768 * 1024;
/** 每次编码为 base64 的字节数（必须是 3 的倍数，避免分片间出现 padding） */
const BASE64_ENCODE_BYTES_PER_CHUNK = 3 * 512 * 1024;
/** 文本 / 二进制分块写盘的块大小 */
const WRITE_CHUNK_BYTES = 4 * 1024 * 1024;

const MIME_BY_EXT: Readonly<Record<string, string>> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.ogv': 'video/ogg',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.pdf': 'application/pdf',
};

// ───────────────────────── WebGL / GPU 性能开关（须在 app ready 前调用） ─────────────────────────

app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');
app.commandLine.appendSwitch('ignore-gpu-blocklist');

// ───────────────────────── 全局状态 ─────────────────────────

let mainWindow: BrowserWindow | null = null;
let ipcRegistered = false;

// ───────────────────────── 通用工具 ─────────────────────────

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => {
    setImmediate(resolve);
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function parseFilters(value: unknown): SaveFileFilter[] {
  if (!Array.isArray(value)) return [];
  const filters: SaveFileFilter[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    const name = typeof item.name === 'string' ? item.name : '文件';
    if (!isStringArray(item.extensions)) continue;
    // Electron 要求扩展名不带前导点
    const extensions = item.extensions.map((ext) => ext.replace(/^\.+/, '')).filter((ext) => ext.length > 0);
    if (extensions.length > 0) filters.push({ name, extensions });
  }
  return filters;
}

/** 允许通过系统浏览器打开的协议白名单 */
function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:';
  } catch {
    return false;
  }
}

function getDevServerUrl(): string | null {
  const raw = process.env.VITE_DEV_SERVER_URL;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** CLI 无头批量渲染上下文（协议见 cli/README.md） */
interface CliContext {
  jobPath: string;
  query: string;
}

function readArgValue(flag: string): string | null {
  const prefix = `--${flag}=`;
  for (const arg of process.argv) {
    if (arg.startsWith(prefix)) {
      const v = arg.slice(prefix.length).trim();
      if (v) return v;
    }
  }
  return null;
}

/** 优先读取新 `--vitrine-*` 参数，兼容旧 `--artfan-*` 参数 */
function readCompatArg(vitrineFlag: string, legacyFlag: string): string | null {
  return readArgValue(vitrineFlag) ?? readArgValue(legacyFlag);
}

function hasCompatFlag(vitrineFlag: string, legacyFlag: string): boolean {
  return (
    process.argv.includes(`--${vitrineFlag}`) ||
    process.argv.includes(`--${vitrineFlag}=1`) ||
    readArgValue(vitrineFlag) !== null ||
    process.argv.includes(`--${legacyFlag}`) ||
    process.argv.includes(`--${legacyFlag}=1`) ||
    readArgValue(legacyFlag) !== null
  );
}

/** 优先读取新 `VITRINE_*` 环境变量，可选兼容旧 `ARTFAN_*` 环境变量 */
function readCompatEnv(vitrineKey: string, legacyKey?: string): string | undefined {
  const primary = process.env[vitrineKey];
  if (typeof primary === 'string' && primary.trim().length > 0) return primary.trim();
  if (legacyKey) {
    const legacy = process.env[legacyKey];
    if (typeof legacy === 'string' && legacy.trim().length > 0) return legacy.trim();
  }
  return undefined;
}

function getCliContext(): CliContext | null {
  const jobPath =
    readCompatEnv('VITRINE_CLI_JOB', 'ARTFAN_CLI_JOB') ??
    readCompatArg('vitrine-cli-job', 'artfan-cli-job');
  const isCli =
    readCompatEnv('VITRINE_CLI', 'ARTFAN_CLI') === '1' ||
    readCompatEnv('VITRINE_HEADLESS', 'ARTFAN_HEADLESS') === '1' ||
    hasCompatFlag('vitrine-cli', 'artfan-cli') ||
    hasCompatFlag('vitrine-headless', 'artfan-headless') ||
    Boolean(jobPath);
  if (!isCli || !jobPath) return null;
  const query =
    readCompatEnv('VITRINE_RENDERER_QUERY', 'ARTFAN_RENDERER_QUERY') ??
    `cli=1&job=${encodeURIComponent(jobPath)}`;
  return { jobPath, query };
}

const CLI_CONTEXT = getCliContext();

// ───────────────────────── CLI 自动退出（结果文件落盘或渲染层通知完成后 app.quit） ─────────────────────────

/** 已知的结果文件绝对路径集合（来自参数 / 环境变量 / 任务单 JSON） */
const cliResultPaths = new Set<string>();
let cliQuitStarted = false;
let cliQuitExitCode = 0;
let cliForceExitTimer: ReturnType<typeof setTimeout> | null = null;

function normalizeFsPath(filePath: string): string {
  const resolved = path.resolve(filePath);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function addCliResultPath(candidate: unknown): void {
  if (typeof candidate !== 'string' || candidate.trim().length === 0) return;
  cliResultPaths.add(normalizeFsPath(candidate.trim()));
}

function isCliResultPath(filePath: string): boolean {
  return CLI_CONTEXT !== null && cliResultPaths.has(normalizeFsPath(filePath));
}

if (CLI_CONTEXT) {
  addCliResultPath(readCompatEnv('VITRINE_CLI_RESULT', 'ARTFAN_CLI_RESULT'));
  addCliResultPath(readCompatArg('vitrine-cli-result', 'artfan-cli-result'));
}

/** 从任务单 JSON 补充 resultFile 路径（不阻塞启动；CLI 传参与任务单内路径通常一致） */
async function hydrateCliResultPathsFromJob(): Promise<void> {
  if (!CLI_CONTEXT) return;
  try {
    const raw = await fs.readFile(CLI_CONTEXT.jobPath, 'utf8');
    const job: unknown = JSON.parse(raw);
    if (isRecord(job)) addCliResultPath(job.resultFile);
  } catch {
    // 任务单读取失败时仍可用参数/环境变量里的结果路径与控制台通知兜底
  }
}

/**
 * CLI 模式统一退出入口：
 * 1. 清理可能拦截 `before-quit` / 窗口 `close` 的监听器并销毁全部窗口；
 * 2. 在所有平台（含 macOS，默认 window-all-closed 不退出）显式调用 `app.quit()`；
 * 3. 兜底看门狗：若 2s 内仍未退出（如外部句柄挂住事件循环），强制 `app.exit` 保证进程必然结束。
 */
function quitFromCli(exitCode = 0): void {
  if (!CLI_CONTEXT) return;
  cliQuitExitCode = exitCode;
  if (cliQuitStarted) return;
  cliQuitStarted = true;

  app.removeAllListeners('before-quit');
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.removeAllListeners('close');
      win.destroy();
    }
  }

  cliForceExitTimer = setTimeout(() => {
    app.exit(cliQuitExitCode);
  }, 2000);
  app.once('will-quit', () => {
    if (cliForceExitTimer !== null) clearTimeout(cliForceExitTimer);
  });

  app.quit();
}

/** 结果文件已确认写盘后调度退出（给 IPC 回包与外部 CLI 轮询留出极短窗口） */
function scheduleCliQuit(exitCode: number, delayMs = 50): void {
  if (!CLI_CONTEXT || cliQuitStarted) return;
  setTimeout(() => quitFromCli(exitCode), delayMs);
}

function inferMimeType(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(PROJECT_EXT) || lower.endsWith(LEGACY_PROJECT_EXT)) return 'application/json';
  return MIME_BY_EXT[path.extname(lower)] ?? 'application/octet-stream';
}

/** 规范 base64 负载：兼容 data: URL 前缀、换行空白与 base64url */
function normalizeBase64(input: string): string {
  let raw = input.trim();
  if (raw.startsWith('data:')) {
    const commaIndex = raw.indexOf(',');
    if (commaIndex === -1) {
      throw new Error('无效的 data URL：缺少逗号分隔符');
    }
    raw = raw.slice(commaIndex + 1);
  }
  raw = raw.replace(/\s+/g, '');
  if (raw.length === 0) return '';
  raw = raw.replace(/-/g, '+').replace(/_/g, '/');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(raw)) {
    throw new Error('无效的 base64 数据');
  }
  const remainder = raw.length % 4;
  if (remainder === 1) {
    throw new Error('无效的 base64 长度');
  }
  if (remainder > 0) {
    raw += '='.repeat(4 - remainder);
  }
  return raw;
}

/** 确保工程文件名以 .vitrine.json 结尾（旧 .artfan.json 默认名规范化为 .vitrine.json） */
function ensureProjectExtension(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(PROJECT_EXT)) return filePath;
  if (lower.endsWith(LEGACY_PROJECT_EXT)) {
    return `${filePath.slice(0, -LEGACY_PROJECT_EXT.length)}${PROJECT_EXT}`;
  }
  if (lower.endsWith('.json')) return `${filePath.slice(0, -'.json'.length)}${PROJECT_EXT}`;
  return `${filePath}${PROJECT_EXT}`;
}

async function writeBufferFully(handle: fs.FileHandle, buffer: Buffer): Promise<void> {
  let offset = 0;
  while (offset < buffer.length) {
    const { bytesWritten } = await handle.write(buffer, offset, buffer.length - offset);
    if (bytesWritten <= 0) {
      throw new Error('写入文件失败：磁盘写入返回 0 字节');
    }
    offset += bytesWritten;
  }
}

/**
 * 分块把 base64（或 Uint8Array）写入磁盘。
 * 每写完一块让出一次事件循环，避免 4K/长视频导出时主进程卡死、窗口“未响应”。
 */
async function writeBinaryPayload(filePath: string, payload: unknown): Promise<number> {
  if (typeof payload !== 'string' && !(payload instanceof Uint8Array)) {
    throw new TypeError('dataBase64 必须是 base64 字符串或 Uint8Array');
  }

  // 先在内存校验 base64，非法数据直接抛错，避免在磁盘上留下半截文件
  const normalized = typeof payload === 'string' ? normalizeBase64(payload) : null;

  const handle = await fs.open(filePath, 'w');
  let totalBytes = 0;
  try {
    if (normalized !== null) {
      for (let offset = 0; offset < normalized.length; offset += BASE64_CHARS_PER_CHUNK) {
        const end = Math.min(offset + BASE64_CHARS_PER_CHUNK, normalized.length);
        const chunk = Buffer.from(normalized.slice(offset, end), 'base64');
        if (chunk.length > 0) {
          await writeBufferFully(handle, chunk);
          totalBytes += chunk.length;
        }
        if (end < normalized.length) await yieldToEventLoop();
      }
    } else if (payload instanceof Uint8Array) {
      for (let offset = 0; offset < payload.length; offset += WRITE_CHUNK_BYTES) {
        const end = Math.min(offset + WRITE_CHUNK_BYTES, payload.length);
        const chunk = Buffer.from(payload.buffer, payload.byteOffset + offset, end - offset);
        await writeBufferFully(handle, chunk);
        totalBytes += chunk.length;
        if (end < payload.length) await yieldToEventLoop();
      }
    }
  } finally {
    await handle.close();
  }
  return totalBytes;
}

/** 分块写入 UTF-8 文本（工程 JSON 内嵌素材时可能达到数十 MB） */
async function writeTextChunked(filePath: string, text: string): Promise<void> {
  const buffer = Buffer.from(text, 'utf8');
  const handle = await fs.open(filePath, 'w');
  try {
    for (let offset = 0; offset < buffer.length; offset += WRITE_CHUNK_BYTES) {
      const end = Math.min(offset + WRITE_CHUNK_BYTES, buffer.length);
      await writeBufferFully(handle, buffer.subarray(offset, end));
      if (end < buffer.length) await yieldToEventLoop();
    }
  } finally {
    await handle.close();
  }
}

/** 分块编码 Buffer → data URL，避免大文件一次性同步编码阻塞主进程 */
async function bufferToDataUrl(buffer: Buffer, mime: string): Promise<string> {
  const parts: string[] = [];
  for (let offset = 0; offset < buffer.length; offset += BASE64_ENCODE_BYTES_PER_CHUNK) {
    const end = Math.min(offset + BASE64_ENCODE_BYTES_PER_CHUNK, buffer.length);
    parts.push(buffer.toString('base64', offset, end));
    if (end < buffer.length) await yieldToEventLoop();
  }
  return `data:${mime};base64,${parts.join('')}`;
}

function getDialogParent(): BrowserWindow | null {
  if (mainWindow && !mainWindow.isDestroyed()) return mainWindow;
  const focused = BrowserWindow.getFocusedWindow();
  return focused && !focused.isDestroyed() ? focused : null;
}

// ───────────────────────── IPC Handlers（CONTRACTS §3.8 + CLI 静默保存） ─────────────────────────

function registerIpcHandlers(): void {
  if (ipcRegistered) return;
  ipcRegistered = true;

  // vitrine:save-file ← SaveFileOptions → { canceled, filePath? }
  ipcMain.handle(IPC_CHANNELS.saveFile, async (_event, payload: unknown): Promise<SaveFileResult> => {
    if (!isRecord(payload)) {
      throw new TypeError('save-file 参数必须是对象');
    }
    const defaultPath = typeof payload.defaultPath === 'string' ? payload.defaultPath : 'export.png';
    const filters = parseFilters(payload.filters);

    const options = {
      title: '保存文件',
      defaultPath,
      filters: filters.length > 0 ? filters : [{ name: '所有文件', extensions: ['*'] }],
    };
    const parent = getDialogParent();
    const result = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options);

    if (result.canceled || !result.filePath) {
      return { canceled: true };
    }
    await writeBinaryPayload(result.filePath, payload.dataBase64);
    return { canceled: false, filePath: result.filePath };
  });

  // vitrine:open-media → { canceled, files: { name, path, size }[] }
  ipcMain.handle(IPC_CHANNELS.openMedia, async (): Promise<OpenMediaResult> => {
    const options = {
      title: '导入图片或视频素材',
      properties: ['openFile', 'multiSelections'] as ('openFile' | 'multiSelections')[],
      filters: [
        { name: '图片与视频', extensions: [...MEDIA_EXTENSIONS] },
        { name: '图片', extensions: [...IMAGE_EXTENSIONS] },
        { name: '视频', extensions: [...VIDEO_EXTENSIONS] },
        { name: '所有文件', extensions: ['*'] },
      ],
    };
    const parent = getDialogParent();
    const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options);

    if (result.canceled || result.filePaths.length === 0) {
      return { canceled: true, files: [] };
    }

    const stats = await Promise.all(
      result.filePaths.map(async (filePath): Promise<OpenedMediaFile | null> => {
        try {
          const stat = await fs.stat(filePath);
          if (!stat.isFile()) return null;
          return { name: path.basename(filePath), path: filePath, size: stat.size };
        } catch {
          return null;
        }
      }),
    );

    const files = stats.filter((item): item is OpenedMediaFile => item !== null);
    return { canceled: false, files };
  });

  // vitrine:read-data-url ← filePath → data:<mime>;base64,...
  ipcMain.handle(IPC_CHANNELS.readDataUrl, async (_event, filePath: unknown): Promise<string> => {
    if (typeof filePath !== 'string' || filePath.trim().length === 0) {
      throw new TypeError('read-data-url 需要有效的文件路径');
    }
    const resolved = path.resolve(filePath);
    let buffer: Buffer;
    try {
      buffer = await fs.readFile(resolved);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`读取文件失败（${path.basename(resolved)}）：${reason}`);
    }
    return bufferToDataUrl(buffer, inferMimeType(resolved));
  });

  // vitrine:save-project ← { json, suggestedName } → { canceled, filePath? }
  ipcMain.handle(IPC_CHANNELS.saveProject, async (_event, payload: unknown): Promise<SaveFileResult> => {
    if (!isRecord(payload) || typeof payload.json !== 'string') {
      throw new TypeError('save-project 参数必须包含 json 字符串');
    }
    const suggestedName =
      typeof payload.suggestedName === 'string' && payload.suggestedName.trim().length > 0
        ? payload.suggestedName.trim()
        : '未命名作品';

    const options = {
      title: '保存工程',
      defaultPath: ensureProjectExtension(suggestedName),
      filters: [{ name: 'Vitrine 工程', extensions: ['vitrine.json', 'artfan.json', 'json'] }],
    };
    const parent = getDialogParent();
    const result = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options);

    if (result.canceled || !result.filePath) {
      return { canceled: true };
    }
    const targetPath = result.filePath.toLowerCase().endsWith('.json')
      ? result.filePath
      : `${result.filePath}${PROJECT_EXT}`;
    await writeTextChunked(targetPath, payload.json);
    return { canceled: false, filePath: targetPath };
  });

  // vitrine:open-project → { canceled, filePath?, json? }
  ipcMain.handle(IPC_CHANNELS.openProject, async (): Promise<OpenProjectResult> => {
    const options = {
      title: '打开工程',
      properties: ['openFile'] as 'openFile'[],
      filters: [
        { name: 'Vitrine 工程', extensions: ['vitrine.json', 'artfan.json', 'json'] },
        { name: '所有文件', extensions: ['*'] },
      ],
    };
    const parent = getDialogParent();
    const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options);

    if (result.canceled || result.filePaths.length === 0) {
      return { canceled: true };
    }
    const filePath = result.filePaths[0];
    const json = await fs.readFile(filePath, 'utf8');
    return { canceled: false, filePath, json };
  });

  // vitrine:reveal ← filePath
  ipcMain.handle(IPC_CHANNELS.reveal, async (_event, filePath: unknown): Promise<void> => {
    if (typeof filePath !== 'string' || filePath.trim().length === 0) {
      throw new TypeError('reveal 需要有效的文件路径');
    }
    shell.showItemInFolder(path.resolve(filePath));
  });

  // vitrine:app-info → { version, platform, arch }
  ipcMain.handle(IPC_CHANNELS.appInfo, async (): Promise<AppInfo> => {
    return {
      version: app.getVersion(),
      platform: process.platform,
      arch: process.arch,
    };
  });

  // vitrine:save-file-silent ← { filePath, dataBase64 } → { filePath, bytesWritten }（CLI 批量导出用）
  ipcMain.handle(IPC_CHANNELS.saveFileSilent, async (_event, payload: unknown): Promise<SaveFileSilentResult> => {
    if (!isRecord(payload) || typeof payload.filePath !== 'string' || payload.filePath.trim().length === 0) {
      throw new TypeError('save-file-silent 需要有效的 filePath');
    }
    const targetPath = path.resolve(payload.filePath);
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    const bytesWritten = await writeBinaryPayload(targetPath, payload.dataBase64);

    // CLI 模式下：结果文件已由 writeBinaryPayload 写完并关闭句柄，随后主进程自动退出。
    // 不依赖外部脚本 SIGTERM，也不破坏 cli/*.mjs 对 resultFile 的轮询/exit 读取约定。
    if (CLI_CONTEXT && isCliResultPath(targetPath)) {
      let exitCode = 0;
      try {
        if (typeof payload.dataBase64 === 'string') {
          const text = Buffer.from(normalizeBase64(payload.dataBase64), 'base64').toString('utf8');
          const parsed: unknown = JSON.parse(text);
          if (isRecord(parsed) && parsed.ok === false) exitCode = 1;
        }
      } catch {
        // 结果 JSON 解析失败不影响退出；外部 CLI 读取结果文件时会自行报错
      }
      scheduleCliQuit(exitCode);
    }

    return { filePath: targetPath, bytesWritten };
  });
}

// ───────────────────────── 中文应用菜单 ─────────────────────────

function sendMenuAction(action: MenuActionId): void {
  const target = BrowserWindow.getFocusedWindow() ?? mainWindow;
  if (target && !target.isDestroyed()) {
    target.webContents.send(IPC_CHANNELS.menu, action);
  }
}

function showAboutDialog(): void {
  const parent = getDialogParent();
  const detail = [`版本 ${app.getVersion()}`, `平台 ${process.platform} (${process.arch})`, `Electron ${process.versions.electron}`].join('\n');
  const options = {
    type: 'info' as const,
    title: `关于 ${APP_DISPLAY_NAME}`,
    message: APP_DISPLAY_NAME,
    detail,
    buttons: ['好'],
  };
  if (parent) {
    void dialog.showMessageBox(parent, options);
  } else {
    void dialog.showMessageBox(options);
  }
}

function buildApplicationMenu(): void {
  const isMac = process.platform === 'darwin';

  const macAppMenu: MenuItemConstructorOptions[] = isMac
    ? [
        {
          label: APP_NAME,
          submenu: [
            { label: `关于 ${APP_NAME}`, role: 'about' },
            { type: 'separator' },
            { label: `隐藏 ${APP_NAME}`, role: 'hide' },
            { label: '隐藏其他', role: 'hideOthers' },
            { label: '全部显示', role: 'unhide' },
            { type: 'separator' },
            { label: `退出 ${APP_NAME}`, role: 'quit' },
          ],
        },
      ]
    : [];

  // 说明：Space 若注册为原生菜单加速键，会在 macOS（NSMenu 忽略 registerAccelerator）
  // 与 Windows 上吞掉文本输入框中的空格。因此这里仅作展示，实际的空格播放/暂停由
  // preload 在非输入态下派发同一条 `toggle-play` 动作。
  const playPauseItem: MenuItemConstructorOptions = isMac
    ? {
        label: '播放 / 暂停',
        sublabel: '空格',
        click: () => sendMenuAction('toggle-play'),
      }
    : {
        label: '播放 / 暂停',
        accelerator: 'Space',
        registerAccelerator: false,
        click: () => sendMenuAction('toggle-play'),
      };

  const template: MenuItemConstructorOptions[] = [
    ...macAppMenu,
    {
      label: '文件',
      submenu: [
        { label: '打开工程…', accelerator: 'CmdOrCtrl+O', click: () => sendMenuAction('open-project') },
        { label: '保存工程…', accelerator: 'CmdOrCtrl+S', click: () => sendMenuAction('save-project') },
        { type: 'separator' },
        { label: '导出作品…', accelerator: 'CmdOrCtrl+E', click: () => sendMenuAction('export') },
        { type: 'separator' },
        isMac ? { label: '关闭窗口', role: 'close' } : { label: '退出', role: 'quit' },
      ],
    },
    {
      label: '编辑',
      submenu: [
        { label: '撤销', accelerator: 'CmdOrCtrl+Z', click: () => sendMenuAction('undo') },
        { label: '重做', accelerator: 'Shift+CmdOrCtrl+Z', click: () => sendMenuAction('redo') },
        { type: 'separator' },
        { label: '剪切', role: 'cut' },
        { label: '复制', role: 'copy' },
        { label: '粘贴', role: 'paste' },
        { label: '全选', role: 'selectAll' },
      ],
    },
    {
      label: '视图',
      submenu: [
        playPauseItem,
        { label: '显示 / 隐藏 HUD', accelerator: 'CmdOrCtrl+Shift+H', click: () => sendMenuAction('toggle-hud') },
        { type: 'separator' },
        { label: '实际大小', role: 'resetZoom' },
        { label: '放大', role: 'zoomIn' },
        { label: '缩小', role: 'zoomOut' },
        { type: 'separator' },
        { label: '重新加载', role: 'reload' },
        {
          label: '切换开发者工具',
          role: 'toggleDevTools',
          accelerator: isMac ? 'Alt+Command+I' : 'Ctrl+Shift+I',
        },
        { type: 'separator' },
        { label: '切换全屏', role: 'togglefullscreen' },
      ],
    },
    {
      label: '窗口',
      submenu: [
        { label: '最小化', role: 'minimize' },
        ...(isMac
          ? ([{ label: '缩放', role: 'zoom' }] satisfies MenuItemConstructorOptions[])
          : ([
              {
                label: '最大化 / 还原',
                click: () => {
                  const target = BrowserWindow.getFocusedWindow() ?? mainWindow;
                  if (!target || target.isDestroyed()) return;
                  if (target.isMaximized()) {
                    target.unmaximize();
                  } else {
                    target.maximize();
                  }
                },
              },
            ] satisfies MenuItemConstructorOptions[])),
        { type: 'separator' },
        { label: '关闭窗口', role: 'close' },
        ...(isMac
          ? ([{ type: 'separator' }, { label: '前置全部窗口', role: 'front' }] satisfies MenuItemConstructorOptions[])
          : []),
      ],
    },
    {
      label: '帮助',
      role: 'help',
      submenu: [
        { label: '快捷键与使用帮助', accelerator: 'CmdOrCtrl+/', click: () => sendMenuAction('open-help') },
        ...(isMac
          ? []
          : ([{ type: 'separator' }, { label: `关于 ${APP_DISPLAY_NAME}`, click: () => showAboutDialog() }] satisfies MenuItemConstructorOptions[])),
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ───────────────────────── 窗口创建与导航防护 ─────────────────────────

const WINDOW_STATE_FILENAME = 'window-state.json';
const WINDOW_STATE_DEBOUNCE_MS = 400;
const DEFAULT_WIDTH_RATIO = 0.82;
const DEFAULT_HEIGHT_RATIO = 0.84;
const DEFAULT_MIN_WIDTH = 1120;
const DEFAULT_MAX_WIDTH = 1440;
const DEFAULT_MIN_HEIGHT = 700;
const DEFAULT_MAX_HEIGHT = 900;
const CLI_WINDOW_WIDTH = 1440;
const CLI_WINDOW_HEIGHT = 900;
/** 标题栏可拖动条带：取窗口顶部 min(40, height) 高、水平中段 25%~75% */
const TITLEBAR_STRIP_HEIGHT = 40;
const TITLEBAR_STRIP_LEFT_RATIO = 0.25;
const TITLEBAR_STRIP_RIGHT_RATIO = 0.75;
/** 标题栏条带与某个显示器 workArea 的最小重叠像素，确保用户能拖动和关闭窗口 */
const MIN_TITLEBAR_OVERLAP_WIDTH = 120;
const MIN_TITLEBAR_OVERLAP_HEIGHT = 24;

interface SavedWindowState {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  isMaximized: boolean;
}

interface InitialWindowPlacement {
  width: number;
  height: number;
  minWidth: number;
  minHeight: number;
  center: boolean;
  x?: number;
  y?: number;
  shouldMaximize: boolean;
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** 默认窗口尺寸：工作区宽×0.82、高×0.84，夹在 [1120,1440]×[700,900]；工作区本身更小时不超出工作区 */
function computeDefaultWindowSize(workArea: { width: number; height: number }): { width: number; height: number } {
  const areaWidth = Math.max(1, Math.floor(workArea.width));
  const areaHeight = Math.max(1, Math.floor(workArea.height));
  const width = clampNumber(
    Math.round(workArea.width * DEFAULT_WIDTH_RATIO),
    Math.min(DEFAULT_MIN_WIDTH, areaWidth),
    Math.min(DEFAULT_MAX_WIDTH, areaWidth),
  );
  const height = clampNumber(
    Math.round(workArea.height * DEFAULT_HEIGHT_RATIO),
    Math.min(DEFAULT_MIN_HEIGHT, areaHeight),
    Math.min(DEFAULT_MAX_HEIGHT, areaHeight),
  );
  return { width, height };
}

function getWindowStateFilePath(): string {
  return path.join(app.getPath('userData'), WINDOW_STATE_FILENAME);
}

function readSavedWindowState(): SavedWindowState | null {
  if (CLI_CONTEXT) return null;
  try {
    const raw = readFileSync(getWindowStateFilePath(), 'utf8');
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return null;

    const state: SavedWindowState = {
      isMaximized: parsed.isMaximized === true,
    };
    if (typeof parsed.x === 'number' && Number.isFinite(parsed.x)) {
      state.x = Math.round(parsed.x);
    }
    if (typeof parsed.y === 'number' && Number.isFinite(parsed.y)) {
      state.y = Math.round(parsed.y);
    }
    if (typeof parsed.width === 'number' && Number.isFinite(parsed.width) && parsed.width > 0) {
      state.width = Math.round(parsed.width);
    }
    if (typeof parsed.height === 'number' && Number.isFinite(parsed.height) && parsed.height > 0) {
      state.height = Math.round(parsed.height);
    }
    return state;
  } catch {
    // 文件不存在、读取失败或 JSON 损坏时静默回退默认
    return null;
  }
}

function writeSavedWindowState(state: Required<SavedWindowState>): void {
  if (CLI_CONTEXT) return;
  try {
    const filePath = getWindowStateFilePath();
    mkdirSync(path.dirname(filePath), { recursive: true });
    writeFileSync(filePath, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
  } catch {
    // 写盘失败不影响主流程
  }
}

/**
 * 判断窗口标题栏可拖动条带是否在至少一个现存显示器的 workArea 内露出足够区域（兼容多屏负坐标）。
 * 条带为顶部 min(40, height) 高、水平中段 25%~75%；
 * 仅窗口底部或边角留在屏幕内（如上方外接屏拔除后 y=-700）不算可见。
 */
function isBoundsVisibleOnAnyDisplay(bounds: Rectangle, displays: readonly { workArea: Rectangle }[]): boolean {
  const stripLeft = bounds.x + bounds.width * TITLEBAR_STRIP_LEFT_RATIO;
  const stripRight = bounds.x + bounds.width * TITLEBAR_STRIP_RIGHT_RATIO;
  const stripTop = bounds.y;
  const stripBottom = bounds.y + Math.min(TITLEBAR_STRIP_HEIGHT, bounds.height);

  return displays.some((display) => {
    const area = display.workArea;
    const overlapWidth = Math.min(stripRight, area.x + area.width) - Math.max(stripLeft, area.x);
    const overlapHeight = Math.min(stripBottom, area.y + area.height) - Math.max(stripTop, area.y);
    return overlapWidth >= MIN_TITLEBAR_OVERLAP_WIDTH && overlapHeight >= MIN_TITLEBAR_OVERLAP_HEIGHT;
  });
}

function isPointInRect(x: number, y: number, rect: Rectangle): boolean {
  return x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height;
}

function computeOverlapArea(a: Rectangle, b: Rectangle): number {
  const overlapWidth = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const overlapHeight = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  if (overlapWidth <= 0 || overlapHeight <= 0) return 0;
  return overlapWidth * overlapHeight;
}

/** 选出尺寸限幅的目标显示器：优先保存矩形中心点所在屏，其次最大交集屏，找不到回退主屏 */
function resolveTargetWorkArea(
  saved: SavedWindowState,
  displays: readonly { workArea: Rectangle }[],
  primaryWorkArea: Rectangle,
): Rectangle {
  const { x, y, width, height } = saved;
  if (displays.length > 0 && x !== undefined && y !== undefined) {
    if (width !== undefined && height !== undefined) {
      const savedRect: Rectangle = { x, y, width, height };
      const centerX = x + width / 2;
      const centerY = y + height / 2;
      const byCenter = displays.find((display) => isPointInRect(centerX, centerY, display.workArea));
      if (byCenter) return byCenter.workArea;

      let bestWorkArea: Rectangle | null = null;
      let bestOverlap = 0;
      for (const display of displays) {
        const overlap = computeOverlapArea(savedRect, display.workArea);
        if (overlap > bestOverlap) {
          bestOverlap = overlap;
          bestWorkArea = display.workArea;
        }
      }
      if (bestWorkArea) return bestWorkArea;
    } else {
      const byOrigin = displays.find((display) => isPointInRect(x, y, display.workArea));
      if (byOrigin) return byOrigin.workArea;
    }
  }

  return primaryWorkArea;
}

function resolveInitialWindowPlacement(): InitialWindowPlacement {
  if (CLI_CONTEXT) {
    // CLI 无头模式固定尺寸、居中（窗口保持隐藏），不读取也不写入用户偏好
    return {
      width: CLI_WINDOW_WIDTH,
      height: CLI_WINDOW_HEIGHT,
      minWidth: DEFAULT_MIN_WIDTH,
      minHeight: DEFAULT_MIN_HEIGHT,
      center: true,
      shouldMaximize: false,
    };
  }

  const displays = screen.getAllDisplays();
  const primaryWorkArea = screen.getPrimaryDisplay().workArea;
  const saved = readSavedWindowState();
  const targetWorkArea = saved
    ? resolveTargetWorkArea(saved, displays, primaryWorkArea)
    : primaryWorkArea;
  const defaults = computeDefaultWindowSize(targetWorkArea);
  const minWidth = Math.min(DEFAULT_MIN_WIDTH, Math.max(1, Math.floor(targetWorkArea.width)));
  const minHeight = Math.min(DEFAULT_MIN_HEIGHT, Math.max(1, Math.floor(targetWorkArea.height)));

  if (!saved) {
    return {
      width: defaults.width,
      height: defaults.height,
      minWidth,
      minHeight,
      center: true,
      shouldMaximize: false,
    };
  }

  const widthLimit = Math.max(1, Math.floor(targetWorkArea.width));
  const heightLimit = Math.max(1, Math.floor(targetWorkArea.height));
  const width = saved.width !== undefined ? clampNumber(saved.width, minWidth, widthLimit) : defaults.width;
  const height = saved.height !== undefined ? clampNumber(saved.height, minHeight, heightLimit) : defaults.height;

  let validPosition: { x: number; y: number } | null = null;
  if (saved.x !== undefined && saved.y !== undefined) {
    const candidate: Rectangle = { x: saved.x, y: saved.y, width, height };
    if (isBoundsVisibleOnAnyDisplay(candidate, displays)) {
      validPosition = { x: candidate.x, y: candidate.y };
    }
  }

  return {
    width,
    height,
    minWidth,
    minHeight,
    center: validPosition === null,
    ...(validPosition ?? {}),
    shouldMaximize: saved.isMaximized,
  };
}

/** 监听窗口变化持久化窗口状态（仅非 CLI 模式挂载）；最大化/全屏时不把当前尺寸当普通尺寸记录 */
function attachWindowStatePersistence(win: BrowserWindow): void {
  let lastNormalBounds: Rectangle = win.getNormalBounds();
  let saveTimer: ReturnType<typeof setTimeout> | null = null;

  const captureNormalBounds = (): void => {
    if (win.isDestroyed()) return;
    if (!win.isMaximized() && !win.isFullScreen() && !win.isMinimized()) {
      lastNormalBounds = win.getBounds();
    }
  };

  const writeNow = (): void => {
    if (saveTimer !== null) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    if (win.isDestroyed()) return;
    captureNormalBounds();
    writeSavedWindowState({
      x: Math.round(lastNormalBounds.x),
      y: Math.round(lastNormalBounds.y),
      width: Math.round(lastNormalBounds.width),
      height: Math.round(lastNormalBounds.height),
      isMaximized: win.isMaximized() || win.isFullScreen(),
    });
  };

  const scheduleSave = (): void => {
    if (saveTimer !== null) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      writeNow();
    }, WINDOW_STATE_DEBOUNCE_MS);
  };

  captureNormalBounds();

  win.on('resize', scheduleSave);
  win.on('move', scheduleSave);
  win.on('maximize', scheduleSave);
  win.on('unmaximize', scheduleSave);
  win.on('enter-full-screen', scheduleSave);
  win.on('leave-full-screen', scheduleSave);
  win.on('close', writeNow);
  win.on('closed', () => {
    if (saveTimer !== null) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
  });
}

function createMainWindow(): BrowserWindow {
  const isMac = process.platform === 'darwin';
  const initialPlacement = resolveInitialWindowPlacement();
  const positionOptions: Pick<BrowserWindowConstructorOptions, 'x' | 'y' | 'center'> =
    !initialPlacement.center && initialPlacement.x !== undefined && initialPlacement.y !== undefined
      ? { x: initialPlacement.x, y: initialPlacement.y, center: false }
      : { center: true };

  const platformChrome: BrowserWindowConstructorOptions = isMac
    ? {
        titleBarStyle: 'hiddenInset',
        trafficLightPosition: { x: 16, y: 16 },
      }
    : {
        titleBarStyle: 'hidden',
        titleBarOverlay: {
          color: BG_COLOR,
          symbolColor: TITLEBAR_SYMBOL_COLOR,
          height: TITLEBAR_OVERLAY_HEIGHT,
        },
      };

  const win = new BrowserWindow({
    title: APP_DISPLAY_NAME,
    width: initialPlacement.width,
    height: initialPlacement.height,
    minWidth: initialPlacement.minWidth,
    minHeight: initialPlacement.minHeight,
    backgroundColor: BG_COLOR,
    show: false,
    autoHideMenuBar: false,
    ...positionOptions,
    ...platformChrome,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      preload: path.join(__dirname, 'preload.js'),
      backgroundThrottling: false,
      webgl: true,
    },
  });

  if (!CLI_CONTEXT) {
    attachWindowStatePersistence(win);
  }

  // 等首帧渲染完成再显示，避免白闪；CLI 无头模式保持隐藏
  win.once('ready-to-show', () => {
    if (win.isDestroyed()) return;
    if (CLI_CONTEXT) return;
    if (initialPlacement.shouldMaximize) win.maximize();
    win.show();
  });

  if (CLI_CONTEXT) {
    const CLI_LOG_PREFIX = '[vitrine-cli]';
    win.webContents.on('console-message', (_event, level, message) => {
      const isCliLog = message.includes(CLI_LOG_PREFIX) || message.includes('[artfan-cli]');
      if (!isCliLog) return;

      if (level >= 3) process.stderr.write(`${message}\n`);
      else process.stdout.write(`${message}\n`);

      // 渲染层通知完成（writeResult 已 await 完成）：主进程主动 app.quit()
      if (message.includes('全部完成')) {
        scheduleCliQuit(0, 50);
        return;
      }

      // 失败通知：先等渲染层把 { ok: false } 写进 resultFile（写盘成功会走 saveFileSilent 立即退出），
      // 若结果文件写不进去，1.5s 后兜底以退出码 1 退出，避免无头进程永久挂起。
      if (level >= 3 && message.includes('失败')) {
        setTimeout(() => quitFromCli(1), 1500);
      }
    });
    win.webContents.on('render-process-gone', (_event, details) => {
      process.stderr.write(`[vitrine-cli] 渲染进程异常退出：${details.reason}\n`);
      app.exit(1);
    });
  }

  // 外部链接一律交给系统浏览器，不在应用内开新窗口
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  // 禁止页面顶层导航离开应用自身（防误触链接把画布替换成外部网页）
  const devServerUrl = getDevServerUrl();
  const allowedOrigin = devServerUrl ? new URL(devServerUrl).origin : null;
  win.webContents.on('will-navigate', (event, url) => {
    let allowed = false;
    try {
      const parsed = new URL(url);
      allowed = allowedOrigin !== null ? parsed.origin === allowedOrigin : parsed.protocol === 'file:';
    } catch {
      allowed = false;
    }
    if (!allowed) {
      event.preventDefault();
      if (isSafeExternalUrl(url)) {
        void shell.openExternal(url);
      }
    }
  });

  // 应用不使用 <webview>，直接禁用
  win.webContents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });

  if (devServerUrl) {
    void win.loadURL(CLI_CONTEXT ? `${devServerUrl}?${CLI_CONTEXT.query}` : devServerUrl);
    if (process.env.VITRINE_DEVTOOLS === '1' && !CLI_CONTEXT) {
      win.webContents.once('did-finish-load', () => {
        if (!win.isDestroyed()) {
          win.webContents.openDevTools({ mode: 'detach' });
        }
      });
    }
  } else if (CLI_CONTEXT) {
    void win.loadFile(path.join(__dirname, '../dist/index.html'), {
      search: CLI_CONTEXT.query,
    });
  } else {
    void win.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  win.on('closed', () => {
    if (mainWindow === win) {
      mainWindow = null;
    }
  });

  mainWindow = win;
  return win;
}

// ───────────────────────── 应用生命周期 ─────────────────────────

function bootstrap(): void {
  if (process.platform === 'darwin') {
    app.setAboutPanelOptions({
      applicationName: APP_NAME,
      applicationVersion: app.getVersion(),
      copyright: 'Copyright © 2026 luoboruodai',
    });
  }

  registerIpcHandlers();
  if (CLI_CONTEXT) {
    void hydrateCliResultPathsFromJob();
  } else {
    buildApplicationMenu();
  }
  createMainWindow();

  app.on('activate', () => {
    // CLI 无头模式窗口关闭后不再重建，交由退出流程结束进程
    if (CLI_CONTEXT) return;
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    } else if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

// CLI 无头任务需与正在运行的 GUI 实例并存，不参与单实例锁
const gotSingleInstanceLock = CLI_CONTEXT ? true : app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const win = mainWindow && !mainWindow.isDestroyed() ? mainWindow : BrowserWindow.getAllWindows()[0] ?? null;
    if (!win || win.isDestroyed()) {
      if (app.isReady()) createMainWindow();
      return;
    }
    if (win.isMinimized()) win.restore();
    if (!win.isVisible()) win.show();
    win.focus();
  });

  app.on('window-all-closed', () => {
    // macOS 默认全部窗口关闭不退出，但 CLI 无头模式必须退出
    if (process.platform !== 'darwin' || CLI_CONTEXT) {
      app.quit();
    }
  });

  void app.whenReady().then(bootstrap);
}
