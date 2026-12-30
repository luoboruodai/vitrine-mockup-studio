/**
 * 影棚与预览修复回归护栏：
 *  1. 有可见主产品时替换 set-* 陈设不得改动相机或重置 autoFrame（终审 P1-1）
 *  2. 切换主产品仍应重新构图
 *  3. StageRig 透明导出必须按格式门控，MP4/JPEG 不得隐藏影棚背景（终审 P1-2）
 *  4. 选中角标必须使用独立渲染层 STAGE_LAYER_CUE，避免烘进接触阴影残留鬼影
 *  5. 注册表全部型号在 16:9 与 9:16 下 frameForModel 均返回有限且非零的机位
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

let server;
let storeMod;
let registry;
let framing;

test.before(async () => {
  server = await createServer({
    root: ROOT,
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'error',
  });
  storeMod = await server.ssrLoadModule('/src/store/sceneStore.ts');
  registry = await server.ssrLoadModule('/src/three/registry.ts');
  framing = await server.ssrLoadModule('/src/three/stage/framing.ts');
});

test.after(async () => {
  await server?.close();
});

test('替换展台不改动主产品的手动机位与 autoFrame', () => {
  const st = storeMod.useSceneStore;
  st.getState().resetScene();
  st.getState().addObject('device-phone-pro');
  st.getState().addObject('set-clay-arch');
  // 用户手动调整机位 → autoFrame 关闭
  st.getState().patchCamera({ position: [12, 22, 55], target: [0, 9, 0] });
  assert.equal(st.getState().autoFrame, false);
  const before = structuredClone(st.getState().camera);

  st.getState().switchPrimaryMockup('set-stone-podium');

  assert.equal(st.getState().objects.length, 2, '仍应保持 1 主产品 + 1 展台');
  assert.deepEqual(st.getState().camera, before, '替换展台不得改动相机');
  assert.equal(st.getState().autoFrame, false, '替换展台不得重新打开自动构图');
});

test('切换主产品会重新构图并打开 autoFrame', () => {
  const st = storeMod.useSceneStore;
  st.getState().resetScene();
  st.getState().addObject('device-phone-pro');
  st.getState().patchCamera({ position: [1, 2, 3], target: [0, 0, 0] });
  assert.equal(st.getState().autoFrame, false);

  st.getState().switchPrimaryMockup('pack-paper-cup');

  assert.equal(st.getState().autoFrame, true, '切换主产品应打开自动构图');
  assert.notDeepEqual(st.getState().camera.position, [1, 2, 3], '机位应随新型号更新');
});

test('透明导出按格式门控，MP4 与 JPEG 保留影棚背景', () => {
  const code = stripComments(read('src/three/stage/StageRig.tsx'));
  assert.match(code, /exportSupportsAlpha/, 'StageRig 应计算导出格式是否支持 alpha');
  assert.match(
    code,
    /exportSettings\.kind\s*===\s*'image'[\s\S]{0,80}imageFormat\s*!==\s*'jpeg'[\s\S]{0,80}videoFormat\s*===\s*'webm'/,
    '仅 PNG/WebP 静帧与 WebM 视频可启用透明导出',
  );
  assert.match(
    code,
    /exporting\s*&&\s*exportSettings\.transparent\s*&&\s*exportSupportsAlpha/,
    '透明态必须同时满足导出中、用户勾选、格式支持三个条件',
  );
});

test('选中角标使用独立渲染层，不与接触阴影共层', () => {
  const stage = stripComments(read('src/three/stage/StageRig.tsx'));
  const ui = Number(/STAGE_LAYER_UI\s*=\s*(\d+)/.exec(stage)?.[1]);
  const backdrop = Number(/STAGE_LAYER_BACKDROP\s*=\s*(\d+)/.exec(stage)?.[1]);
  const cue = Number(/STAGE_LAYER_CUE\s*=\s*(\d+)/.exec(stage)?.[1]);
  assert.ok(Number.isInteger(cue), 'StageRig 应导出 STAGE_LAYER_CUE');
  assert.notEqual(cue, ui, '选中角标层不得与接触阴影层相同');
  assert.notEqual(cue, backdrop, '选中角标层不得与背景球层相同');

  const objects = stripComments(read('src/three/stage/SceneObjects.tsx'));
  assert.match(objects, /layers\.set\(STAGE_LAYER_CUE\)/, 'SelectionCue 应写入独立层');
  assert.doesNotMatch(objects, /layers\.set\(STAGE_LAYER_UI\)/, 'SelectionCue 不得再写入接触阴影层');

  const rig = stripComments(read('src/three/stage/CameraRig.tsx'));
  assert.match(rig, /camera\.layers\.enable\(STAGE_LAYER_CUE\)/, '主相机应启用选中角标层');
});

test('全部注册型号在横竖画幅下都能算出有限机位', () => {
  const models = registry.ALL_MODELS;
  assert.ok(models.length >= 41, `注册型号应不少于 41（实际 ${models.length}）`);
  for (const id of ['print-lightbox', 'print-poster-triptych', 'pack-coffee-pouch', 'pack-paper-cup']) {
    assert.ok(registry.getModel(id), `缺少新增样机 ${id}`);
  }
  const base = {
    focalLength: 50,
    position: [0, 18, 62],
    target: [0, 10, 0],
    dofEnabled: false,
    focusDistance: 62,
    aperture: 2.8,
    bokehScale: 2.5,
    autoRotateSpeed: 0,
  };
  for (const def of models) {
    const obj = {
      id: `t_${def.id}`,
      modelId: def.id,
      name: def.nameZh,
      transform: structuredClone(def.defaultTransform),
      params: registry.defaultParamsFor(def),
      media: {},
      visible: true,
      locked: false,
    };
    for (const aspect of [16 / 9, 9 / 16, 1]) {
      const cam = framing.frameForModel(obj, base, aspect);
      for (const v of [...cam.position, ...cam.target, cam.focusDistance]) {
        assert.ok(Number.isFinite(v), `${def.id} @ ${aspect.toFixed(2)} 机位出现非有限值`);
      }
      const dist = Math.hypot(
        cam.position[0] - cam.target[0],
        cam.position[1] - cam.target[1],
        cam.position[2] - cam.target[2],
      );
      assert.ok(dist > 0.5, `${def.id} @ ${aspect.toFixed(2)} 相机距离过小：${dist}`);
    }
  }
});
