/**
 * 渲染进程入口（主控维护）
 */

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/styles/index.css';
import './app.css';
import { App } from './App';
import { registerMediaCacheCleanup, seedInitialScene } from '@/store/sceneStore';
import { disposeMediaCache, evictMediaTexture } from '@/three/media';
import { startHistory } from '@/store/history';
import { getCliJobPath, runCliJob } from '@/cli-runner/runCliJob';

const container = document.getElementById('root');
if (!container) throw new Error('缺少 #root 挂载点');

// 素材删除 / 读档 / 重置时同步释放 GPU 纹理与 <video> 资源
registerMediaCacheCleanup({ evict: evictMediaTexture, clearAll: disposeMediaCache });

const cliJob = getCliJobPath();

if (!cliJob) {
  seedInitialScene();
  startHistory();
}

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if (cliJob) {
  // 等首屏 React 与 R3F 挂载后再启动无头渲染队列
  void runCliJob(cliJob);
}
