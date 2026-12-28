import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { computePlacementUV, applyPlacementToTexture } from '@/three/media/placement';

const base = {
  assetId: 'a1',
  fit: 'cover',
  offsetX: 0,
  offsetY: 0,
  zoom: 1,
  rotation: 0,
  cornerRadius: 0,
  opacity: 1,
};

test('全模式 ClampToEdgeWrapping，零偏移时 offset 必须为 (0,0)', () => {
  for (const fit of ['cover', 'contain', 'stretch']) {
    const tex = new THREE.Texture();
    applyPlacementToTexture(tex, { ...base, fit }, 16 / 9, 9 / 16);
    assert.equal(tex.wrapS, THREE.ClampToEdgeWrapping, `${fit} wrapS`);
    assert.equal(tex.wrapT, THREE.ClampToEdgeWrapping, `${fit} wrapT`);
    assert.ok(Math.abs(tex.offset.x) < 1e-9, `${fit} offset.x = ${tex.offset.x}（疑似二次补偿）`);
    assert.ok(Math.abs(tex.offset.y) < 1e-9, `${fit} offset.y = ${tex.offset.y}（疑似二次补偿）`);
    assert.equal(tex.center.x, 0.5);
    assert.equal(tex.center.y, 0.5);
  }
});

test('cover 裁切长边、contain 完整显示、stretch 不缩放', () => {
  // 纹理 16:9 放进 9:16 竖屏槽位
  const cover = computePlacementUV({ ...base, fit: 'cover' }, 16 / 9, 9 / 16);
  assert.ok(cover.repeatX < 1 && Math.abs(cover.repeatY - 1) < 1e-9);

  const contain = computePlacementUV({ ...base, fit: 'contain' }, 16 / 9, 9 / 16);
  assert.ok(Math.abs(contain.repeatX - 1) < 1e-9 && contain.repeatY > 1);

  const stretch = computePlacementUV({ ...base, fit: 'stretch' }, 16 / 9, 9 / 16);
  assert.equal(stretch.repeatX, 1);
  assert.equal(stretch.repeatY, 1);
});

test('+offsetX 画面右移、+offsetY 画面上移（UV 窗口反向平移），zoom 越大窗口越小', () => {
  const neutral = computePlacementUV(base, 1, 1);
  const right = computePlacementUV({ ...base, offsetX: 0.25 }, 1, 1);
  const up = computePlacementUV({ ...base, offsetY: 0.25 }, 1, 1);
  // Three.js 中 tex.offset 增大 = 采样窗口右移 = 画面左移，故画面右移对应 offset 减小
  assert.ok(right.offsetX < neutral.offsetX, '+offsetX 应使画面右移（UV offset 减小）');
  assert.ok(up.offsetY < neutral.offsetY, '+offsetY 应使画面上移（UV offset 减小）');

  const zoomed = computePlacementUV({ ...base, zoom: 2 }, 1, 1);
  assert.ok(Math.abs(zoomed.repeatX - neutral.repeatX / 2) < 1e-9);
});

test('旋转度转弧度，非法输入不产生 NaN', () => {
  const rot = computePlacementUV({ ...base, rotation: 90 }, 1, 1);
  assert.ok(Math.abs(rot.rotation - Math.PI / 2) < 1e-9);

  const dirty = computePlacementUV({ ...base, zoom: NaN, offsetX: Infinity }, 0, -1);
  for (const [k, v] of Object.entries(dirty)) {
    if (typeof v === 'number') assert.ok(Number.isFinite(v), `${k} = ${v}`);
  }
});
