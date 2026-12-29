/**
 * S11 `ui-panels` — 全窗文件拖拽导入遮罩（配合 S08 `useFileDrop`）
 * 外层 `.af-dropzone--overlay` 为透明非阻塞定位层（pointer-events: none），
 * 内层 `.af-dropzone.af-dropzone--active.af-dropzone__card` 为居中卡片。
 */

import type React from 'react';
import { Upload } from 'lucide-react';
import { useSceneStore } from '@/store/sceneStore';
import { useFileDrop } from '@/three/media';

export function DropOverlay(): React.JSX.Element | null {
  const toast = useSceneStore((s) => s.toast);

  const { dragging } = useFileDrop((assets) => {
    if (assets.length === 0) {
      toast('未识别到可用的图片或视频文件', 'error');
      return;
    }
    toast(`已导入 ${assets.length} 个素材，点击素材可应用到选中样机`, 'success');
  });

  if (!dragging) return null;

  return (
    <div className="af-dropzone--overlay" role="status" aria-live="polite">
      <div className="af-dropzone af-dropzone--active af-dropzone__card">
        <Upload size={30} color="var(--af-accent)" />
        <div>松开即可导入</div>
        <div>PNG · JPG · WebP · GIF · MP4 · WebM · MOV</div>
        <small>按 Esc 取消</small>
      </div>
    </div>
  );
}
