/**
 * 主控集成阶段缺陷的回归护栏（源码级不变量）：
 *  1. BackdropDome 不得进入透明渲染队列（renderOrder 只在各自队列内排序，
 *     transparent:true + depthTest:false 会把整个 3D 场景盖死）
 *  2. 导出文字（textOverlay.ts）与 DOM 预览（TextOverlayLayer.tsx）垂直锚点必须同为居中
 *  3. removeAsset / loadDocument / resetScene 必须触发 GPU 纹理清理回调
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('BackdropDome 留在不透明渲染队列，避免盖住 3D 主体', () => {
  const src = read('src/three/stage/BackdropDome.tsx');
  // 去掉注释后再断言，避免命中说明性文字
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.match(code, /transparent:\s*false/, 'BackdropDome 材质必须 transparent: false');
  assert.match(code, /depthTest:\s*false/, 'BackdropDome 应保持 depthTest: false');
  assert.match(code, /renderOrder=\{-1000\}/, 'BackdropDome 应保持 renderOrder={-1000} 最先绘制');
});

test('导出文字与 DOM 预览的垂直锚点一致（均为居中）', () => {
  const dom = read('src/ui/panels/TextOverlayLayer.tsx');
  assert.match(dom, /translate\(\$\{anchorTranslate\(t\.align\)\},\s*-50%\)/, 'DOM 预览应垂直居中');

  const exp = read('src/export/textOverlay.ts');
  assert.match(exp, /const\s+blockTop\s*=\s*-blockHeight\s*\/\s*2/, '导出端应按 -blockHeight/2 垂直居中');
  assert.match(exp, /const\s+y\s*=\s*blockTop\s*\+\s*i\s*\*\s*lineStep/, '导出端每行基线应相对 blockTop 排布');
});

test('素材删除 / 读档 / 重置均触发纹理缓存清理', () => {
  const store = read('src/store/sceneStore.ts');
  assert.match(store, /export function registerMediaCacheCleanup/, 'store 应暴露清理回调注册口');
  assert.match(store, /mediaCacheCleanup\.evict\?\.\(id\)/, 'removeAsset 应驱逐对应纹理');
  const clearCalls = store.match(/mediaCacheCleanup\.clearAll\?\.\(\)/g) ?? [];
  assert.ok(clearCalls.length >= 2, `loadDocument 与 resetScene 均应清空纹理缓存（实际 ${clearCalls.length} 处）`);

  const main = read('src/main.tsx');
  assert.match(main, /registerMediaCacheCleanup\(\{\s*evict:\s*evictMediaTexture,\s*clearAll:\s*disposeMediaCache\s*\}\)/, '入口应注入纹理清理实现');
});
