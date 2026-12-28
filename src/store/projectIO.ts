/**
 * 工程文件读写（主控维护）
 *
 * Electron 下走 preload IPC 原生对话框；纯浏览器预览时降级为下载 / 文件选择。
 * 读写后同步重置撤销历史，避免跨工程撤销把场景拉回上一个文件。
 */

import { useSceneStore } from './sceneStore';
import { resetHistory } from './history';
import { disposeMediaCache } from '@/three/media';
import type { ProjectDocument } from '@/types/scene';

const FILE_EXT = '.vitrine.json';
/** 旧版工程扩展名：读取兼容，保存默认统一使用 .vitrine.json */
const LEGACY_FILE_EXT = '.artfan.json';

function safeFileName(name: string): string {
  const cleaned = name.replace(/[<>:"/\\|?*]/g, '_').trim();
  const base = cleaned || '未命名工程';
  const lower = base.toLowerCase();
  if (lower.endsWith(FILE_EXT)) return base;
  if (lower.endsWith(LEGACY_FILE_EXT)) {
    return `${base.slice(0, -LEGACY_FILE_EXT.length)}${FILE_EXT}`;
  }
  return `${base}${FILE_EXT}`;
}

/** 序列化工程：若带有 app / brand 品牌字段则统一写 Vitrine */
function serializeDocument(doc: ProjectDocument): string {
  const payload: Record<string, unknown> = { ...doc };
  if ('app' in payload) payload.app = 'Vitrine';
  if ('brand' in payload) payload.brand = 'Vitrine';
  return JSON.stringify(payload, null, 2);
}

function validateDocument(raw: unknown): ProjectDocument {
  if (!raw || typeof raw !== 'object') throw new Error('工程文件不是有效的 JSON 对象');
  // 兼容旧工程：app / brand 字段允许保留旧品牌值，读取时不做强校验
  const doc = raw as Partial<ProjectDocument>;
  if (doc.version !== 1) throw new Error(`不支持的工程版本：${String(doc.version)}`);
  if (!doc.scene || !Array.isArray(doc.scene.objects)) {
    throw new Error('工程文件缺少 scene.objects 数据');
  }
  return {
    version: 1,
    name: typeof doc.name === 'string' && doc.name ? doc.name : '未命名工程',
    updatedAt: typeof doc.updatedAt === 'string' ? doc.updatedAt : new Date().toISOString(),
    quality: doc.quality ?? 'hd',
    scene: doc.scene,
    timeline: doc.timeline ?? useSceneStore.getState().timeline,
    export: doc.export ?? useSceneStore.getState().exportSettings,
    assets: Array.isArray(doc.assets) ? doc.assets : [],
  };
}

export async function saveProject(): Promise<boolean> {
  const st = useSceneStore.getState();
  const doc = st.toDocument();
  const json = serializeDocument(doc);
  const fileName = safeFileName(doc.name);
  const bridge = window.vitrine;

  try {
    if (bridge?.saveProject) {
      const res = await bridge.saveProject(json, fileName);
      if (res.canceled) return false;
      st.toast(`工程已保存：${res.filePath ?? fileName}`);
      return true;
    }
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    st.toast(`工程已导出：${fileName}`);
    return true;
  } catch (err) {
    st.toast(`保存失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    return false;
  }
}

function applyDocument(doc: ProjectDocument): void {
  disposeMediaCache();
  const st = useSceneStore.getState();
  st.setPlaying(false);
  st.loadDocument(doc);
  resetHistory();
  st.toast(`已打开工程「${doc.name}」`);
}

export async function openProject(): Promise<boolean> {
  const st = useSceneStore.getState();
  const bridge = window.vitrine;

  try {
    if (bridge?.openProject) {
      const res = await bridge.openProject();
      if (res.canceled || !res.json) return false;
      applyDocument(validateDocument(JSON.parse(res.json)));
      return true;
    }
    return await new Promise<boolean>((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = `${FILE_EXT},${LEGACY_FILE_EXT},.json,application/json`;
      input.style.display = 'none';
      input.onchange = async () => {
        const file = input.files?.[0];
        input.remove();
        if (!file) {
          resolve(false);
          return;
        }
        try {
          applyDocument(validateDocument(JSON.parse(await file.text())));
          resolve(true);
        } catch (err) {
          st.toast(`打开失败：${err instanceof Error ? err.message : String(err)}`, 'error');
          resolve(false);
        }
      };
      input.addEventListener('cancel', () => {
        input.remove();
        resolve(false);
      });
      document.body.appendChild(input);
      input.click();
    });
  } catch (err) {
    st.toast(`打开失败：${err instanceof Error ? err.message : String(err)}`, 'error');
    return false;
  }
}
