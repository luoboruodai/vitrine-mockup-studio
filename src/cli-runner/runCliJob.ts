/**
 * 无头批量渲染执行器（主控维护）
 *
 * 协议见 `cli/README.md`：主进程以 `?cli=1&job=<任务单路径>` 启动隐藏窗口后，
 * 本模块读取任务单 → 加载工程 → 逐画幅导出 → 写回结果 JSON。
 * 文件读写复用 preload 既有 IPC（readFileAsDataUrl / saveFileSilent），不新增通道。
 */

import { useSceneStore } from '@/store/sceneStore';
import { getActiveCanvas, renderFrameAt } from '@/three/stage';
import {
  collectVisibleAssetIds,
  waitForMediaSettled,
  type MediaLoadFailure,
} from '@/three/media';
import { exportStill, exportVideo, arrayBufferToBase64 } from '@/export';
import type { AspectPresetId, ExportSettings, ProjectDocument } from '@/types/scene';

interface CliTask {
  index: number;
  aspect: AspectPresetId;
  width: number;
  height: number;
  fileName: string;
  settings: Partial<ExportSettings>;
}

interface CliJob {
  version: number;
  projectPath: string;
  outDir: string;
  /** 可选：为空时跳过写结果文件 */
  resultFile?: string;
  tasks: CliTask[];
}

interface CliOutput {
  aspect: string;
  filePath: string;
  width: number;
  height: number;
  durationMs: number;
}

type CliResult =
  | { ok: true; outputs: CliOutput[]; warnings?: MediaLoadFailure[] }
  | { ok: false; error: string; warnings?: MediaLoadFailure[] };

/** 从 URL 查询参数判断是否处于 CLI 无头模式 */
export function getCliJobPath(): string | null {
  if (typeof window === 'undefined') return null;
  const q = new URLSearchParams(window.location.search);
  if (q.get('cli') !== '1') return null;
  return q.get('job');
}

function decodeDataUrlText(dataUrl: string): string {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) throw new Error('文件读取返回了无效的 data URL');
  const meta = dataUrl.slice(0, comma);
  const payload = dataUrl.slice(comma + 1);
  if (meta.includes(';base64')) {
    const bin = atob(payload);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
  }
  return decodeURIComponent(payload);
}

function encodeTextBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

function joinPath(dir: string, name: string): string {
  const sep = dir.includes('\\') && !dir.includes('/') ? '\\' : '/';
  return dir.endsWith('/') || dir.endsWith('\\') ? `${dir}${name}` : `${dir}${sep}${name}`;
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

/** 等待 3D 画布挂载并完成首帧渲染（最多 30 秒） */
async function waitForCanvas(timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const c = getActiveCanvas();
    if (c && c.width > 0 && c.height > 0) {
      await nextFrame();
      await nextFrame();
      return;
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error('等待 3D 画布初始化超时（30s）');
}

async function writeResult(resultFile: string, result: CliResult): Promise<void> {
  if (!resultFile || !resultFile.trim()) {
    console.log('[vitrine-cli] 未指定 resultFile，跳过写入结果文件');
    return;
  }
  const bridge = window.vitrine;
  if (!bridge?.saveFileSilent) return;
  await bridge.saveFileSilent({
    filePath: resultFile,
    dataBase64: encodeTextBase64(JSON.stringify(result, null, 2)),
  });
}

export async function runCliJob(jobPath: string): Promise<void> {
  const bridge = window.vitrine;
  const log = (msg: string) => console.log(`[vitrine-cli] ${msg}`);

  if (!bridge) {
    console.error('[vitrine-cli] 缺少 Electron 桥接（window.vitrine），无法执行无头渲染');
    return;
  }

  let resultFile = '';
  let mediaWarnings: MediaLoadFailure[] = [];
  try {
    log(`读取任务单 ${jobPath}`);
    const job = JSON.parse(decodeDataUrlText(await bridge.readFileAsDataUrl(jobPath))) as CliJob;
    resultFile = typeof job.resultFile === 'string' ? job.resultFile : '';

    // 按 JSON 内容校验，不按扩展名拦截：同时兼容 .vitrine.json 与旧版 .artfan.json 工程
    log(`加载工程 ${job.projectPath}`);
    const doc = JSON.parse(
      decodeDataUrlText(await bridge.readFileAsDataUrl(job.projectPath)),
    ) as ProjectDocument;
    if (!doc || doc.version !== 1 || !doc.scene) {
      throw new Error('工程文件格式无效（需要 version: 1 且包含 scene）');
    }

    const store = useSceneStore.getState();
    store.setPlaying(false);
    store.loadDocument(structuredClone(doc));

    await waitForCanvas();

    /**
     * 轮询等待画幅框容器与画布 drawing buffer 双双收敛到目标宽高比。
     * 必须比对目标值而非「容器 vs 画布」：React 尚未提交新画幅时旧容器与旧画布本就自洽，
     * 会误判为已同步，导致导出把上一档画幅的画面硬拉伸。
     */
    async function waitForCanvasAspectSync(targetRatio: number, timeoutMs = 5000): Promise<void> {
      const deadline = performance.now() + timeoutMs;
      const near = (a: number, b: number): boolean => Math.abs(a - b) / b < 0.015;
      while (performance.now() < deadline) {
        const c = document.querySelector('canvas');
        if (c && c.clientWidth > 0 && c.clientHeight > 0 && c.width > 0 && c.height > 0) {
          const boxRatio = c.clientWidth / c.clientHeight;
          const bufRatio = c.width / c.height;
          if (near(boxRatio, targetRatio) && near(bufRatio, targetRatio)) {
            await nextFrame();
            return;
          }
        }
        await nextFrame();
      }
      log('警告：等待画布同步到目标画幅超时，按当前尺寸继续导出');
    }

    // 素材就绪门禁：进入逐画幅渲染前等待可见对象引用素材进入终态，避免隐藏对象误拦截或空白样机静默出片
    const assetIds = collectVisibleAssetIds();
    const { assets } = useSceneStore.getState();
    const assetKindById = new Map(assets.map((asset) => [asset.id, asset.kind]));
    const failures = await waitForMediaSettled(assetIds, 15000);

    if (failures.length === 0) {
      log(`素材就绪：${assetIds.length} 个`);
    } else {
      for (const failure of failures) {
        log(`素材加载失败：${failure.name}（${failure.code}）：${failure.message}`);
      }
      mediaWarnings = failures;

      const failedAssetIds = new Set(failures.map((failure) => failure.assetId));
      const hasVideoFailure = failures.some(
        (failure) => assetKindById.get(failure.assetId) === 'video',
      );
      const allReferencedFailed =
        assetIds.length > 0 && assetIds.every((id) => failedAssetIds.has(id));

      if (hasVideoFailure || allReferencedFailed) {
        const reasons = [
          ...(hasVideoFailure ? ['有视频素材加载失败'] : []),
          ...(allReferencedFailed ? ['被引用素材全部加载失败'] : []),
        ].join('，');
        throw new Error(
          `${reasons}，已中止导出：${failures
            .map((failure) => `${failure.name}（${failure.code}）：${failure.message}`)
            .join('；')}`,
        );
      }

      log(`警告：${failures.length} 个图片素材加载失败，继续导出其余样机`);
    }

    const outputs: CliOutput[] = [];
    for (const task of job.tasks) {
      const started = performance.now();
      log(`渲染 ${task.fileName}（${task.width}×${task.height}）`);

      const st = useSceneStore.getState();
      st.setAspect(task.aspect);
      st.patchExport(task.settings);

      // 等 React 应用新画幅，并轮询到 R3F 真正把画布 drawing buffer 调到新比例
      // （固定等几帧不可靠：ResizeObserver → setState → gl.setSize 是异步链路）
      await waitForCanvasAspectSync(task.width / task.height);
      await renderFrameAt(useSceneStore.getState().playhead);
      await nextFrame();

      const liveCanvas = document.querySelector('canvas');
      log(
        `画幅 ${task.aspect} → 画布 ${liveCanvas?.width ?? 0}×${liveCanvas?.height ?? 0}` +
          `（容器 ${liveCanvas?.clientWidth ?? 0}×${liveCanvas?.clientHeight ?? 0}）`,
      );

      const settings = useSceneStore.getState().exportSettings;
      const res =
        settings.kind === 'video'
          ? await exportVideo(settings)
          : await exportStill(settings);

      const filePath = joinPath(job.outDir, task.fileName);
      const dataBase64 = arrayBufferToBase64(await res.blob.arrayBuffer());
      await bridge.saveFileSilent({ filePath, dataBase64 });

      outputs.push({
        aspect: task.aspect,
        filePath,
        width: res.width,
        height: res.height,
        durationMs: Math.round(performance.now() - started),
      });
      log(`完成 ${task.fileName}（${outputs[outputs.length - 1].durationMs}ms）`);
    }

    await writeResult(resultFile, {
      ok: true,
      outputs,
      ...(mediaWarnings.length > 0 ? { warnings: mediaWarnings } : {}),
    });
    log(`全部完成，共 ${outputs.length} 个文件`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[vitrine-cli] 失败：${message}`);
    try {
      await writeResult(resultFile, {
        ok: false,
        error: message,
        ...(mediaWarnings.length > 0 ? { warnings: mediaWarnings } : {}),
      });
    } catch {
      // 结果文件写不进去时只能靠非零退出与 stderr 暴露
    }
    // 入口为 void runCliJob(...)，写完失败结果后不再重抛，避免渲染进程 unhandledrejection
    return;
  }
}
