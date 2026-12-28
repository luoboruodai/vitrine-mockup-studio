/**
 * S11 `ui-panels` — 全窗文件拖拽导入遮罩（配合 S08 `useFileDrop`）
 * 样式使用 S12 的 `.af-dropzone.af-dropzone--active.af-dropzone--overlay`
 */

import type React from 'react';
import { Upload } from 'lucide-react';
import { useSceneStore } from '@/store/sceneStore';
import { useFileDrop } from '@/three/media';

export function DropOverlay(): React.JSX.Element | null {
  const toast = useSceneStore((s) => s.toast);

  const active = useFileDrop((assets) => {
    if (assets.length === 0) {
      toast('未识别到可用的图片或视频文件', 'error');
      return;
    }
    toast(`已导入 ${assets.length} 个素材，点击素材可应用到选中样机`, 'success');
  });

  if (!active) return null;

  return (
    <div className="af-dropzone af-dropzone--active af-dropzone--overlay" role="status">
      <Upload size={30} color="var(--af-accent)" />
      <div>松开以导入图片 / 视频</div>
      <div
        style={{
          fontFamily: 'var(--af-font-sans)',
          fontSize: 12,
          color: 'var(--af-text-dim)',
        }}
      >
        支持 PNG、JPG、WebP、GIF、MP4、WebM、MOV
      </div>
    </div>
  );
}
