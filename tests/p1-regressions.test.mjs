/**
 * Vitrine 1.1.0 终审 fix-first 六项 P1 行为回归测试（X3 席位 p1-regression-tests）
 *
 * 按 6.3-astra 终审裁决后的目标行为编写断言，不因 X1 / X2 修复尚未落盘而放宽：
 *  1. P1-01 saveCurrentAsPreset('测试预设')（单参数调用）：静态场景与含 timeline.simple / tracks 的
 *     动态场景均不抛 DataCloneError（也不抛其它错），userPresets 长度严格 +1，快照与时间轴内容完整且可序列化；
 *  2. P1-02 带图手机 → 切 set-* 展台（1 主产品 + 1 展台）→ 切普通样机 / 手表 / 再切展台，全程原地替换保持 1+1；
 *  3. P1-03 对带图主产品直接 switchObjectModel 到 0 槽位 set-*：不丢失原主产品对象、不变为 0 槽位展台、贴图绑定仍在；
 *  4. P1-04 贴图迁移：空同名槽位不抢占已填素材槽位；接受视频的槽位切到仅接受图片的同名槽位不生成不兼容绑定；
 *  5. P1-05 duplicateObject 后 activeSlot 指向副本或已清空（绝不留在原件上），placeAssetsIntoTarget 只改副本贴图；
 *  6. P1-06 选中无槽位 set-* 展台时 placeAssetsIntoTarget 只把素材收入 assets，不改已有手机贴图、不增对象。
 *
 * 加载与边界说明：
 *  - 与 tests/switch-mockup.test.mjs 一致，统一通过同一个 Vite ssrLoadModule（middlewareMode）加载
 *    sceneStore、registry 与 DropOverlay.tsx，保证 store 与模型注册表是同一模块实例；
 *  - placeAssetsIntoTarget 是 DropOverlay.tsx 直接导出的纯 store 编排函数（不挂载 React 组件、不触发文件解码或 DOM 事件），
 *    因此这里直接调用真实函数做行为断言，不降级为源码正则断言，也不需要伪造浏览器窗口；
 *  - 素材 url 全部使用保留域 `.invalid` 字符串，不发起网络请求、不做真实纹理加载；
 *  - 按席位铁律，本席仅执行 node --check 语法检查，未运行 node --test / npm test / npm run build / electron。
 *
 * R2 异步竞态追加（Y3 席位 async-race-tests，按 6.3-astra R2 修复后的目标行为断言）：
 *  7. R2-ASYNC-01 零槽位展台松手（落点「只入库」）→ 解码完成前选中已贴图手机 A → 导入完成：
 *     手机 A 贴图与参数完全不变、对象不变，素材只进 assets；
 *  8. R2-ASYNC-02 手机 A 松手 → 解码完成前选中同样已贴图手机 B → 导入完成：
 *     B 的已有贴图绝不被覆盖（降级只入库或仍只作用于 A）；
 *  9. R2-ASYNC-03 A 槽位导入 → 复制得到 B → A 异步导入在 duplicateObject 后完成 → 粘贴素材 C：
 *     activeSlot 不回 A（activeSlot?.objectId !== A），placeAssetsIntoTarget([C]) 不改原件 A 任何贴图；
 * 10. R2-ASYNC-04 弹窗打开时松手 → 解码完成前关闭弹窗 → 导入完成：
 *     素材只进 assets，场景对象与贴图零变化。
 *
 * R3 同槽位投放会话身份竞态追加（Z1 席位 same-slot-race-tests，针对 R3-P1-01 目标行为断言）：
 * 11. R3-ASYNC-05 同一已占用槽位（A.screen 绑 X）连续拖入慢文件 V 与快文件 P → 先放行 P 贴上 P，
 *     再放行 V → A.screen 仍是 P，V 降级只入库（按文件名/索引独立放行 MockImage 解码驱动）；
 * 12. R3-ASYNC-06 A.screen 绑 X 拖入新文件挂起解码 → 期间 assignMedia 手动换为 Y → 放行解码：
 *     A.screen 仍是 Y，新素材只入库；
 * 13. R3-ASYNC-07 手机 A（device-phone-pro，screen 绑 X）拖入挂起解码 → 期间 switchObjectModel
 *     切到共用 screen 槽位的平板（device-tablet-pro，X 迁移到平板 screen）→ 放行解码：
 *     新素材只入库，平板 screen 保持迁移后的 X。
 *
 * R2 驱动方式（不降级为纯源码断言的真实行为链路）：
 *  - 统一复用本文件的 Vite ssrLoadModule 加载真实 sceneStore、DropOverlay.tsx、useFileDrop（经 DropOverlay
 *    挂载触发）与 MediaSlotCard.tsx，模块加载阶段保持纯 Node（不预置 window/document，避免三方库误判为浏览器）；
 *  - 渲染与事件阶段通过 React 19 内部 dispatcher 槽位挂一个最小确定性 Hook 运行时（支持 useState/useRef/
 *    useMemo/useCallback/useEffect/useSyncExternalStore 等，同步 flush、unmount 完整执行清理函数），
 *    配合原生 EventTarget 实现的 window 桩直接挂载真实 DropOverlay 组件并派发真实 dragenter / drop 事件；
 *  - 用可控的 MockFileReader（microtask 返回 dataURL）与 MockImage（img.src 登记到 pending 队列而不自动 onload）
 *    拦截真实 ingest.ts 的图片解码步骤：实现「松手 → 解码挂起中改选中/关弹窗 → 再放行解码完成」的精确交错；
 *    全程调用真实 ingestFile / useFileDrop / DropOverlay onAssets / placeAssetsIntoTarget，不 mock 业务模块；
 *  - Case 3 通过 window.vitrine.openMediaFiles 的 deferred Promise 拦截 MediaSlotCard「导入新素材」按钮触发的
 *    真实 handleImport（经 pickAndIngestMedia Electron 桥分支），在 Promise 未完成时 duplicateObject，再放行
 *    文件读取与图片解码，驱动真实异步回调在复制后执行并尝试写回 activeSlot，随后调用真实 placeAssetsIntoTarget；
 *  - 仅当 MediaSlotCard.tsx 无法在纯 Node 下经 Vite SSR 加载时，Case 3 才对该组件环节降级为「store 行为断言 +
 *    去注释后的源码契约断言」并用 t.diagnostic 明示；其余用例无降级路径。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { createServer } from 'vite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let viteServer;
let sceneStoreMod;
let registryMod;
let dropOverlayMod;
let textureCacheMod = null;
let mediaSlotCardMod = null;
let savedInitialState = null;

const store = () => sceneStoreMod.useSceneStore;
const getState = () => store().getState();
const placeAssetsIntoTarget = (assets, options) =>
  dropOverlayMod.placeAssetsIntoTarget(assets, options);

function captureNonFunctionState() {
  const snapshot = {};
  for (const [key, value] of Object.entries(getState())) {
    if (typeof value !== 'function') snapshot[key] = structuredClone(value);
  }
  return snapshot;
}

function restoreInitialState() {
  if (!savedInitialState || !sceneStoreMod?.useSceneStore) return;
  const patch = {};
  for (const [key, value] of Object.entries(savedInitialState)) {
    patch[key] = structuredClone(value);
  }
  store().setState(patch);
}

function resetSceneForTest() {
  getState().resetScene();
  store().setState({
    assets: [],
    userPresets: [],
    toasts: [],
    activeSlot: null,
    selectedObjectId: null,
    selectedTextId: null,
    exporting: false,
    exportProgress: 0,
    exportDialogOpen: false,
    playhead: 0,
    aspect: 'auto',
  });
}

test.before(async () => {
  viteServer = await createServer({
    root: ROOT,
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'error',
  });
  sceneStoreMod = await viteServer.ssrLoadModule('/src/store/sceneStore.ts');
  registryMod = await viteServer.ssrLoadModule('/src/three/registry.ts');
  dropOverlayMod = await viteServer.ssrLoadModule('/src/ui/panels/DropOverlay.tsx');
  assert.equal(
    typeof dropOverlayMod?.placeAssetsIntoTarget,
    'function',
    'DropOverlay.tsx 必须导出 placeAssetsIntoTarget 供拖入与粘贴共用',
  );
  try {
    // DropOverlay 已通过 @/three/media 传递加载 textureCache；单独取出用于每个用例后清理媒体缓存
    textureCacheMod = await viteServer.ssrLoadModule('/src/three/media/textureCache.ts');
  } catch {
    textureCacheMod = null;
  }
  savedInitialState = captureNonFunctionState();
});

test.beforeEach(() => {
  resetSceneForTest();
});

test.afterEach(() => {
  cleanupAsyncRaceEnvironment();
  restoreInitialState();
});

test.after(async () => {
  cleanupAsyncRaceEnvironment();
  restoreInitialState();
  await viteServer?.close();
});

// ───────────────────────── 测试辅助 ─────────────────────────

let seq = 0;
function uniqueId(prefix) {
  seq += 1;
  return `x3-${prefix}-${seq}-${Math.random().toString(36).slice(2, 8)}`;
}

function makeAsset(overrides = {}) {
  const kind = overrides.kind ?? 'image';
  const id = overrides.id ?? uniqueId('asset');
  const ext = kind === 'video' ? 'mp4' : 'png';
  return {
    id,
    name: `fixture-${id}.${ext}`,
    kind,
    url: `https://example.invalid/${id}.${ext}`,
    width: kind === 'video' ? 1920 : 1200,
    height: kind === 'video' ? 1080 : 1600,
    ...(kind === 'video' ? { duration: 5 } : {}),
    ...overrides,
  };
}

function requireModel(modelId) {
  const def = registryMod.getModel(modelId);
  assert.ok(def, `模型注册表中必须存在 ${modelId}`);
  return def;
}

function isSetObject(obj) {
  return obj.modelId.startsWith('set-') || registryMod.getModel(obj.modelId)?.category === 'set';
}

function getObjectById(id, label = '对象查找') {
  const obj = getState().objects.find((o) => o.id === id);
  assert.ok(obj, `${label}：场景中必须存在 id 为 ${id} 的对象`);
  return obj;
}

function expectSaveWithoutDataCloneError(runSave, label) {
  try {
    runSave();
  } catch (err) {
    const detail = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    assert.fail(`${label}：saveCurrentAsPreset 不得抛错（尤其不得抛 DataCloneError），实际抛出：${detail}`);
  }
}

function assertPlacementCount(obj, assetId, expectedCount, label) {
  const count = Object.values(obj.media).filter((p) => p?.assetId === assetId).length;
  assert.equal(count, expectedCount, `${label}：素材 ${assetId} 绑定次数应为 ${expectedCount}，实际 ${count}`);
}

function findSingleAddedPreset(beforeIds, countBefore) {
  const after = getState().userPresets;
  assert.equal(
    after.length,
    countBefore + 1,
    `保存成功后 userPresets 长度必须严格 +1（期望 ${countBefore + 1}，实际 ${after.length}）`,
  );
  const added = after.filter((p) => !beforeIds.has(p.id));
  assert.equal(added.length, 1, '必须恰好新增 1 个用户预设，且新预设 id 唯一');
  return added[0];
}

function assertSlotAcceptsAsset(slotSpec, asset, label) {
  assert.ok(slotSpec, `${label}：贴图所在槽位必须存在于当前模型定义中`);
  assert.ok(
    slotSpec.accept === 'both' || slotSpec.accept === asset.kind,
    `${label}：槽位 ${slotSpec.id}（accept=${slotSpec.accept}）不能绑定 ${asset.kind} 素材 ${asset.id}`,
  );
}

// ───────────────────────── P1-01 保存用户预设不抛 DataCloneError ─────────────────────────

test('P1-01 静态场景：saveCurrentAsPreset(\'测试预设\') 不抛 DataCloneError，userPresets +1 且快照完整', () => {
  const asset = makeAsset({ name: 'static-poster.png' });
  getState().addAssets([asset]);

  const phoneId = getState().addObject('device-phone-pro', { name: '静态主视觉手机' });
  getState().assignMedia(phoneId, 'screen', asset.id);
  getState().updatePlacement(phoneId, 'screen', { fit: 'contain', zoom: 1.15 });
  getState().updateObjectTransform(phoneId, {
    position: [11.5, 3.25, -8],
    rotation: [0, 32, 0],
    scale: [1.2, 1.2, 1.2],
  });
  getState().addTextLayer({ text: 'STATIC CAMPAIGN', x: 0.28, y: 0.72 });
  getState().patchEnvironment({ intensity: 1.4, rotation: 0.45 });
  getState().patchBackdrop({ mode: 'color', color: '#22384a' });
  getState().patchStage({ floorColor: '#18222d', reflectionStrength: 0.5 });
  getState().patchCamera({ focalLength: 85, position: [14, 22, 58] });
  getState().patchPost({ bloom: 0.3, contrast: 1.12 });
  getState().setAspect('4:5');

  const expectedSnapshot = getState().snapshot();
  const expectedTimeline = structuredClone(getState().timeline);
  assert.equal(expectedTimeline.tracks.length, 0, '前置自检：静态场景无关键帧轨道');
  assert.equal(expectedTimeline.simple.endCamera, null, '前置自检：静态场景无 simple 结束相机关键帧');
  assert.equal(getState().timeline.simple.enabled, true, '前置自检：默认 simple.enabled 为 true 也不应误判抛错');

  const beforeIds = new Set(getState().userPresets.map((p) => p.id));
  const countBefore = getState().userPresets.length;

  expectSaveWithoutDataCloneError(
    () => getState().saveCurrentAsPreset('测试预设'),
    'P1-01 静态场景',
  );

  const preset = findSingleAddedPreset(beforeIds, countBefore);
  assert.equal(preset.name, '测试预设');
  assert.deepEqual(preset.snapshot, expectedSnapshot, '保存的 snapshot 必须与保存前完整场景快照逐字段一致');
  assert.deepEqual(
    JSON.parse(JSON.stringify(preset.snapshot)),
    expectedSnapshot,
    'snapshot 必须可无损 JSON 序列化（不含 Immer Draft Proxy 或循环引用）',
  );

  const snapPhone = preset.snapshot.objects.find((o) => o.id === phoneId);
  assert.ok(snapPhone, '快照中必须保留原手机对象');
  assert.equal(snapPhone.name, '静态主视觉手机');
  assert.equal(snapPhone.media.screen?.assetId, asset.id, '快照中手机 screen 贴图绑定不得丢失');
  assert.deepEqual(snapPhone.transform.position, [11.5, 3.25, -8]);
  assert.equal(preset.snapshot.textLayers.length, 1);
  assert.equal(preset.snapshot.textLayers[0].text, 'STATIC CAMPAIGN');
  assert.equal(preset.snapshot.backdrop.color, '#22384a');
  assert.equal(preset.snapshot.aspect, '4:5');
  if (preset.timeline !== undefined) {
    assert.deepEqual(preset.timeline, expectedTimeline, '若静态预设携带 timeline，其内容必须与当前时间轴一致');
  }
  assert.doesNotThrow(() => JSON.stringify(preset), '完整用户预设必须可 JSON.stringify 以持久化到 localStorage');
});

test('P1-01 动态场景（timeline.simple + tracks）：保存不抛 DataCloneError 且快照与时间轴完整', () => {
  const asset = makeAsset({ name: 'animated-screen.png' });
  getState().addAssets([asset]);
  const phoneId = getState().addObject('device-phone-pro', { name: '动态主角手机' });
  getState().assignMedia(phoneId, 'screen', asset.id);

  const startPose = {
    position: [-12, 0, 0],
    rotation: [0, -20, 0],
    scale: [1, 1, 1],
  };
  const endPose = {
    position: [14, 6, -5],
    rotation: [0, 35, 0],
    scale: [1.3, 1.3, 1.3],
  };

  getState().patchTimeline({
    duration: 6,
    fps: 60,
    playing: false,
    loop: true,
    autoKeyframe: false,
    simple: {
      enabled: true,
      easing: 'expoInOut',
      startCamera: { position: [0, 18, 60], target: [0, 8, 0], focalLength: 50 },
      endCamera: { position: [24, 26, 48], target: [4, 10, 0], focalLength: 70 },
      startPoses: { [phoneId]: startPose },
      endPoses: { [phoneId]: endPose },
    },
  });
  getState().setTracks([
    {
      id: uniqueId('track-pos'),
      path: `obj:${phoneId}.transform.position`,
      label: '位置关键帧',
      keyframes: [
        { id: uniqueId('kf'), time: 0, value: [-12, 0, 0], easing: 'easeInOut' },
        { id: uniqueId('kf'), time: 3, value: [14, 6, -5], easing: 'expoOut' },
      ],
    },
    {
      id: uniqueId('track-fov'),
      path: 'camera.focalLength',
      label: '焦距',
      keyframes: [
        { id: uniqueId('kf'), time: 0, value: 50, easing: 'linear' },
        { id: uniqueId('kf'), time: 6, value: 70, easing: 'easeOut' },
      ],
    },
  ]);
  getState().updateObjectTransform(phoneId, { position: [2, 1, -1] });
  getState().patchCamera({ focalLength: 60 });

  const expectedSnapshot = getState().snapshot();
  const expectedTimeline = structuredClone(getState().timeline);
  assert.ok(expectedTimeline.tracks.length >= 1, '前置自检：动态场景包含 tracks');
  assert.ok(expectedTimeline.simple.endCamera, '前置自检：动态场景包含 timeline.simple.endCamera');
  assert.deepEqual(Object.keys(expectedTimeline.simple.startPoses), [phoneId]);

  const beforeIds = new Set(getState().userPresets.map((p) => p.id));
  const countBefore = getState().userPresets.length;

  expectSaveWithoutDataCloneError(
    () => getState().saveCurrentAsPreset('测试预设'),
    'P1-01 动态场景',
  );

  const preset = findSingleAddedPreset(beforeIds, countBefore);
  assert.equal(preset.name, '测试预设');
  assert.deepEqual(preset.snapshot, expectedSnapshot, '动态场景快照内容必须完整保留');
  assert.equal(preset.snapshot.objects[0]?.media.screen?.assetId, asset.id);

  assert.ok(preset.timeline && typeof preset.timeline === 'object', '动态预设必须保存 timeline 数据');
  assert.deepEqual(preset.timeline.simple, expectedTimeline.simple, 'timeline.simple（起止相机与姿态）必须完整保存');
  assert.deepEqual(preset.timeline.tracks, expectedTimeline.tracks, 'timeline.tracks（关键帧轨道）必须完整保存');

  const roundTripped = JSON.parse(JSON.stringify(preset));
  assert.deepEqual(roundTripped.snapshot, expectedSnapshot, '动态预设 JSON 持久化往返后 snapshot 不丢失');
  assert.deepEqual(roundTripped.timeline.simple, expectedTimeline.simple);
  assert.deepEqual(roundTripped.timeline.tracks, expectedTimeline.tracks);
});

// ───────────────────────── P1-02 展台→普通样机不再叠加 ─────────────────────────

test('P1-02 带图手机与展台保持 1+1：切海报墙、手表、再切展台全程原地替换主产品', () => {
  const asset = makeAsset({ name: 'hero-phone.png' });
  getState().addAssets([asset]);
  const phoneId = getState().addObject('device-phone-pro');
  getState().assignMedia(phoneId, 'screen', asset.id);

  // 1. 带图手机 → switchPrimaryMockup('set-...')：变 2 个对象（1 主产品 + 1 展台）
  getState().switchPrimaryMockup('set-clay-arch');
  let st = getState();
  assert.equal(st.objects.length, 2, '带图手机切 set-* 后必须恰好为 2 个对象（1 主产品 + 1 展台）');
  assert.equal(st.objects[0].id, phoneId, '原带图手机必须保留在原位置，不被展台替换');
  assert.equal(st.objects[0].modelId, 'device-phone-pro');
  assert.equal(st.objects[0].media.screen?.assetId, asset.id, '原带图手机贴图绑定不得丢失');

  const initialSets = st.objects.filter((o) => isSetObject(o));
  const initialPrimaries = st.objects.filter((o) => !isSetObject(o));
  assert.equal(initialSets.length, 1, '场景中必须恰好有 1 个 set-* 展台');
  assert.equal(initialPrimaries.length, 1, '场景中必须恰好有 1 个非 set 主产品');
  assert.equal(initialSets[0].modelId, 'set-clay-arch');
  const setId = initialSets[0].id;
  assert.notEqual(setId, phoneId, '展台与主产品必须是不同对象 id');

  const assertOnePlusOne = (expectedPrimaryModelId, expectedSetModelId, label) => {
    const cur = getState();
    const primaries = cur.objects.filter((o) => !isSetObject(o));
    const sets = cur.objects.filter((o) => isSetObject(o));
    assert.equal(
      cur.objects.length,
      2,
      `${label}：场景对象总数必须保持 2（1 主产品 + 1 展台），实际 ${cur.objects.length}`,
    );
    assert.equal(primaries.length, 1, `${label}：非 set 主产品必须恰好 1 个，实际 ${primaries.length}`);
    assert.equal(sets.length, 1, `${label}：set-* 展台必须恰好 1 个，实际 ${sets.length}`);
    assert.equal(primaries[0].id, phoneId, `${label}：主产品必须原地替换（沿用原 object.id），不得新增或换 id`);
    assert.equal(primaries[0].modelId, expectedPrimaryModelId, `${label}：主产品模型不符`);
    assert.equal(sets[0].id, setId, `${label}：已有展台必须原地替换保留 id，不得删除重建`);
    assert.equal(sets[0].modelId, expectedSetModelId, `${label}：展台模型不符`);
    assert.deepEqual(
      cur.objects.map((o) => o.id),
      [phoneId, setId],
      `${label}：对象数组位置应保持 [主产品, 展台]，不得追加到末尾造成叠加`,
    );
  };

  // 2. 紧接展台之后（不手动改选中项）切普通样机 print-poster-wall：主产品原地替换而非新增
  getState().switchPrimaryMockup('print-poster-wall');
  assertOnePlusOne('print-poster-wall', 'set-clay-arch', '展台后切 print-poster-wall');

  // 3. 再切手表：仍保持 1 主产品 + 1 展台
  getState().switchPrimaryMockup('device-watch-ultra');
  assertOnePlusOne('device-watch-ultra', 'set-clay-arch', '再切手表 device-watch-ultra');

  // 4. 再切另一个展台：替换原展台而非叠加，手表主产品不动
  getState().switchPrimaryMockup('set-stone-podium');
  assertOnePlusOne('device-watch-ultra', 'set-stone-podium', '再切展台 set-stone-podium');

  // 5. 再切回普通样机，确认 1+1 可往返稳定
  getState().switchPrimaryMockup('device-phone-pro');
  assertOnePlusOne('device-phone-pro', 'set-stone-podium', '展台后再次切回手机');
});

// ───────────────────────── P1-03 跨类切换保护 ─────────────────────────

test('P1-03 跨类切换保护：带图手机 switchObjectModel 到 0 槽位展台不会丢主产品或贴图绑定', () => {
  const setDef = requireModel('set-clay-arch');
  assert.equal(setDef.category, 'set', '前置自检：set-clay-arch 必须是 set 类');
  assert.equal(setDef.slots.length, 0, '前置自检：set-clay-arch 必须是 0 槽位展台');

  const asset = makeAsset({ name: 'protected-phone-screen.png' });
  getState().addAssets([asset]);
  const phoneId = getState().addObject('device-phone-pro');
  getState().assignMedia(phoneId, 'screen', asset.id);
  assert.equal(getObjectById(phoneId).media.screen?.assetId, asset.id, '前置自检：手机 screen 已绑定素材');

  getState().switchObjectModel(phoneId, 'set-clay-arch');

  // 允许两种安全结果：① 直接拒绝（手机原样保留）；② 安全规则处理（原手机对象 id 保留为非 set 且贴图仍在）。
  // 两种结果下都不允许原 phoneId 对象变成 0 槽位展台或丢失贴图绑定。
  const survivor = getObjectById(phoneId, 'P1-03 跨类切换后');
  assert.notEqual(survivor.modelId, 'set-clay-arch', '原带图主产品绝不能被原地变成 set-clay-arch');
  assert.equal(isSetObject(survivor), false, '原带图主产品绝不能变成 set 类 0 槽位展台对象');

  const survivorDef = requireModel(survivor.modelId);
  assert.ok(survivorDef.slots.length > 0, '原主产品切换后的模型必须仍有媒体槽位，不能是 0 槽位模型');
  assert.ok(
    getState().assets.some((a) => a.id === asset.id),
    '原贴图素材本身必须仍保留在素材库中',
  );

  const holderEntry = Object.entries(survivor.media).find(
    ([, placement]) => placement?.assetId === asset.id,
  );
  assert.ok(holderEntry, '原主产品对象上必须仍保留原贴图素材绑定');
  assertSlotAcceptsAsset(
    survivorDef.slots.find((s) => s.id === holderEntry[0]),
    asset,
    '跨类保护后原主产品贴图槽位',
  );

  if (survivor.modelId === 'device-phone-pro') {
    assert.equal(
      survivor.media.screen?.assetId,
      asset.id,
      '若拒绝切换保持原手机型号，screen 槽位 assetId 必须原样不变',
    );
    assertPlacementCount(survivor, asset.id, 1, '拒绝切换时素材不得重复或丢失');
  }
});

// ───────────────────────── P1-04 空同名槽不抢占有图槽 + 类型兼容 ─────────────────────────

test('P1-04 空同名槽不抢占：黑胶 sleeveFront 素材切到 pack-serum-pump 后保留在 label', () => {
  const vinylDef = requireModel('print-vinyl-sleeve');
  const serumDef = requireModel('pack-serum-pump');
  assert.ok(vinylDef.slots.some((s) => s.id === 'sleeveFront'), '前置自检：黑胶有 sleeveFront 槽位');
  assert.ok(vinylDef.slots.some((s) => s.id === 'label'), '前置自检：黑胶有同名 label 槽位');
  assert.equal(serumDef.slots.length, 1, '前置自检：精华瓶只有 1 个槽位');
  assert.equal(serumDef.slots[0].id, 'label', '前置自检：精华瓶唯一槽位为 label');

  const asset = makeAsset({ name: 'vinyl-sleeve-art.png', width: 1500, height: 1500 });
  getState().addAssets([asset]);
  const vinylId = getState().addObject('print-vinyl-sleeve');
  getState().assignMedia(vinylId, 'sleeveFront', asset.id);
  // label 明确保持为空，模拟用户只填了封套正面
  assert.equal(getObjectById(vinylId).media.label?.assetId ?? null, null, '前置自检：黑胶 label 为空');
  assert.equal(getObjectById(vinylId).media.sleeveFront?.assetId, asset.id, '前置自检：素材已绑在 sleeveFront');

  getState().switchObjectModel(vinylId, 'pack-serum-pump');

  const switched = getObjectById(vinylId);
  assert.equal(getState().objects.length, 1, '切换模型不得改变对象数量');
  assert.equal(switched.modelId, 'pack-serum-pump', '模型必须已切换为 pack-serum-pump');
  assert.equal(
    switched.media.label?.assetId,
    asset.id,
    '黑胶 sleeveFront 的素材必须迁移到精华瓶 label；不能被源侧空 label 抢占后丢弃',
  );
  assertPlacementCount(switched, asset.id, 1, '切换后素材只绑定一次');
});

test('P1-04 类型兼容：接受视频的槽位切到仅接受图片的同名槽位不生成不兼容绑定', () => {
  const srcDef = requireModel('wear-tee-flat');
  const dstDef = requireModel('pack-mailer-box');
  const srcSlot = srcDef.slots.find((s) => s.id === 'frontPrint');
  const dstSlot = dstDef.slots.find((s) => s.id === 'frontPrint');
  assert.ok(srcSlot && (srcSlot.accept === 'both' || srcSlot.accept === 'video'), '前置自检：源 frontPrint 槽位接受视频');
  assert.equal(dstSlot?.accept, 'image', '前置自检：目标 frontPrint 同名槽位仅接受图片');
  assert.ok(
    dstDef.slots.every((s) => s.accept === 'image'),
    '前置自检：目标 pack-mailer-box 所有槽位均仅接受图片，因此视频素材不应出现在目标任何槽位上',
  );

  const videoAsset = makeAsset({
    kind: 'video',
    name: 'tee-video.mp4',
    width: 1920,
    height: 1080,
    duration: 8,
  });
  getState().addAssets([videoAsset]);
  const objId = getState().addObject('wear-tee-flat');
  getState().assignMedia(objId, 'frontPrint', videoAsset.id);
  assert.equal(getObjectById(objId).media.frontPrint?.assetId, videoAsset.id, '前置自检：视频已绑定到源 frontPrint');

  getState().switchObjectModel(objId, 'pack-mailer-box');

  const switched = getObjectById(objId);
  assert.equal(switched.modelId, 'pack-mailer-box', '模型切换本身应完成（不是靠取消切换来规避类型检查）');
  assert.equal(getState().objects.length, 1, '切换后对象数不变');
  assert.ok(
    Object.prototype.hasOwnProperty.call(switched.media, 'frontPrint'),
    '切换后 media 应包含目标模型 frontPrint 槽位',
  );
  assert.notEqual(
    switched.media.frontPrint?.assetId,
    videoAsset.id,
    '视频素材不得通过「同名槽位优先」被直接复制到仅接受图片的 frontPrint',
  );
  assert.equal(
    switched.media.frontPrint?.assetId ?? null,
    null,
    '无兼容目标槽位时 frontPrint 应保持空绑定（assetId 为 null）',
  );

  for (const [slotId, placement] of Object.entries(switched.media)) {
    if (!placement?.assetId) continue;
    const spec = dstDef.slots.find((s) => s.id === slotId);
    const boundAsset = getState().assets.find((a) => a.id === placement.assetId);
    assert.ok(boundAsset, `槽位 ${slotId} 绑定的素材 ${placement.assetId} 必须在素材库中存在`);
    assertSlotAcceptsAsset(spec, boundAsset, `切换到 ${dstDef.id} 后的槽位 ${slotId}`);
  }
  assertPlacementCount(switched, videoAsset.id, 0, '目标全为仅图片槽位时不应残留视频绑定');
});

// ───────────────────────── P1-05 复制后粘贴只改副本 ─────────────────────────

test('P1-05 复制后粘贴只改副本：activeSlot 不留在原件，placeAssetsIntoTarget 后 A 与 B 贴图各自正确', () => {
  const assetA = makeAsset({ name: 'original-A.png' });
  const assetB = makeAsset({ name: 'paste-into-copy-B.png' });
  getState().addAssets([assetA]);

  const phoneAId = getState().addObject('device-phone-pro');
  getState().assignMedia(phoneAId, 'screen', assetA.id);
  getState().setActiveSlot({ objectId: phoneAId, slotId: 'screen' });
  assert.deepEqual(
    getState().activeSlot,
    { objectId: phoneAId, slotId: 'screen' },
    '前置自检：activeSlot 初始指向手机 A 的 screen',
  );

  const phoneBId = getState().duplicateObject(phoneAId);
  assert.equal(typeof phoneBId, 'string', 'duplicateObject 必须返回副本对象 id');
  assert.notEqual(phoneBId, phoneAId, '副本 B 必须拥有独立的新 object.id');
  assert.equal(getState().objects.length, 2, '复制后场景应有 A、B 两个对象');

  const activeAfterDuplicate = getState().activeSlot;
  assert.ok(
    activeAfterDuplicate === null || activeAfterDuplicate.objectId === phoneBId,
    `复制后 activeSlot 必须指向副本 B 或为 null，实际为 ${JSON.stringify(activeAfterDuplicate)}`,
  );
  assert.notEqual(
    activeAfterDuplicate?.objectId,
    phoneAId,
    '复制后 activeSlot 绝不能继续指向原件 A（否则粘贴会改原件）',
  );

  const aMediaBeforePaste = structuredClone(getObjectById(phoneAId).media);
  assert.equal(getObjectById(phoneBId).media.screen?.assetId, assetA.id, '前置自检：副本 B 初始复制了 A 的贴图');

  const outcome = placeAssetsIntoTarget([assetB]);

  assert.equal(outcome?.objectCreated, false, '场景已有对象时不应为粘贴自动新建样机');
  assert.equal(outcome?.placedCount, 1, '素材 B 应实际贴入 1 个槽位');
  assert.equal(getState().objects.length, 2, '粘贴后对象数量仍应为 2（A 与 B）');
  assert.ok(getState().assets.some((a) => a.id === assetB.id), '素材 B 必须已收入素材库');

  const aAfter = getObjectById(phoneAId);
  const bAfter = getObjectById(phoneBId);
  assert.deepEqual(aAfter.media, aMediaBeforePaste, '原件 A 的全部 media 摆放与绑定必须完全未被修改');
  assert.equal(aAfter.media.screen?.assetId, assetA.id, '原件 A 的 screen 贴图必须保持为素材 A');
  assert.equal(bAfter.media.screen?.assetId, assetB.id, '副本 B 的 screen 贴图必须变为素材 B');
});

// ───────────────────────── P1-06 选中无槽位展台时拖入只入库 ─────────────────────────

test('P1-06 选中无槽位展台时拖入只入库：素材进 assets，手机贴图不变且对象数不增加', () => {
  const originalAsset = makeAsset({ name: 'phone-keep-me.png' });
  const droppedAsset = makeAsset({ name: 'dropped-into-library-only.png' });
  getState().addAssets([originalAsset]);

  const phoneId = getState().addObject('device-phone-pro');
  getState().assignMedia(phoneId, 'screen', originalAsset.id);
  getState().updatePlacement(phoneId, 'screen', { fit: 'contain', zoom: 1.3, offsetX: 0.1 });

  const setId = getState().addObject('set-clay-arch');
  getState().selectObject(setId);
  getState().setActiveSlot(null);

  const setDef = requireModel(getObjectById(setId).modelId);
  assert.equal(setDef.category, 'set');
  assert.equal(setDef.slots.length, 0, '前置自检：选中展台必须为 0 槽位');
  assert.equal(getState().selectedObjectId, setId, '前置自检：当前选中项必须是 set-* 展台');
  assert.equal(getState().activeSlot, null, '前置自检：activeSlot 为空，本用例专测选中展台的落点分支');

  const objectCountBefore = getState().objects.length;
  const objectIdsBefore = getState().objects.map((o) => o.id);
  const phoneMediaBefore = structuredClone(getObjectById(phoneId).media);
  const assetCountBefore = getState().assets.length;

  const outcome = placeAssetsIntoTarget([droppedAsset]);

  assert.ok(
    getState().assets.some((a) => a.id === droppedAsset.id),
    '新拖入素材必须已进入 store.assets 素材库',
  );
  assert.equal(
    getState().assets.length,
    assetCountBefore + 1,
    '素材库 assets 长度必须 +1（新素材只入库）',
  );

  assert.equal(
    getState().objects.length,
    objectCountBefore,
    `对象数量不得增加（期望仍为 ${objectCountBefore}，实际 ${getState().objects.length}）`,
  );
  assert.deepEqual(getState().objects.map((o) => o.id), objectIdsBefore, '不得新建、删除或重排场景对象');

  const phoneAfter = getObjectById(phoneId);
  assert.equal(phoneAfter.modelId, 'device-phone-pro');
  assert.deepEqual(phoneAfter.media, phoneMediaBefore, '已贴图手机的全部 media 贴图参数必须完全未被修改');
  assert.equal(phoneAfter.media.screen?.assetId, originalAsset.id, '手机 screen 必须仍绑定原素材');

  for (const obj of getState().objects) {
    for (const placement of Object.values(obj.media)) {
      assert.notEqual(
        placement?.assetId,
        droppedAsset.id,
        `选中无槽位展台时，新素材 ${droppedAsset.id} 不得贴到任何对象的槽位（包括对象 ${obj.id}）`,
      );
    }
  }

  assert.equal(outcome?.placedCount, 0, '只入库时 placedCount 必须为 0');
  assert.equal(outcome?.objectCreated, false, '只入库时不得自动创建新样机');
  assert.equal(outcome?.libraryOnlyCount, 1, '单素材只入库时 libraryOnlyCount 必须为 1');
});

// ───────────────────────── R2 异步竞态回归（Y3 席位 async-race-tests） ─────────────────────────

const reactSharedInternals =
  React?.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE ?? null;

const activeHarnesses = new Set();
const domGlobalDescriptors = new Map();
let domEnv = null;

const VALID_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

function defineDomGlobal(key, value) {
  if (!domGlobalDescriptors.has(key)) {
    domGlobalDescriptors.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
  }
  Object.defineProperty(globalThis, key, {
    configurable: true,
    enumerable: true,
    writable: true,
    value,
  });
}

function makeDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function withTimeout(promise, ms, label) {
  let timer = null;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`等待超时（${ms}ms）：${label}`)), ms);
      }),
    ]);
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

async function drainAsyncWork(turns = 4) {
  for (let i = 0; i < turns; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

async function waitForCondition(predicate, label, timeoutMs = 3000) {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) {
      assert.fail(`等待超时（${timeoutMs}ms）：${label}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

function depsEqual(prevDeps, nextDeps) {
  if (!Array.isArray(prevDeps) || !Array.isArray(nextDeps)) return false;
  if (prevDeps.length !== nextDeps.length) return false;
  for (let i = 0; i < prevDeps.length; i += 1) {
    if (!Object.is(prevDeps[i], nextDeps[i])) return false;
  }
  return true;
}

/**
 * 最小确定性 React Hook 运行时：仅在 renderFn() 执行期间把 React 19 官方内部 dispatcher 槽位
 * （ReactSharedInternals.H）替换为本运行时，结束后立即恢复；组件卸载时完整执行 effect 清理函数
 * （从而触发 useFileDrop / DropOverlay 的 removeEventListener、clearWatchdog 与 mountedRef=false）。
 */
function createHookHarness(renderFn) {
  assert.ok(
    reactSharedInternals && 'H' in reactSharedInternals,
    'React 19 必须暴露 __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE.H 供 Hook 调度',
  );

  let hooks = [];
  let hookIndex = 0;
  let dirty = false;
  let rendering = false;
  let disposed = false;
  let pendingEffects = [];
  let lastOutput = null;
  let renderCount = 0;

  function scheduleRender() {
    if (disposed) return;
    dirty = true;
    flush();
  }

  function flush() {
    if (disposed || rendering) return;
    rendering = true;
    try {
      let passes = 0;
      while (dirty) {
        passes += 1;
        if (passes > 50) {
          throw new Error('HookHarness 单轮连续渲染超过 50 次，疑似 setState 死循环');
        }
        dirty = false;
        hookIndex = 0;
        pendingEffects = [];
        renderCount += 1;

        const prevH = reactSharedInternals.H;
        reactSharedInternals.H = dispatcher;
        let output;
        try {
          output = renderFn();
        } finally {
          reactSharedInternals.H = prevH;
        }
        lastOutput = output;

        const toRun = pendingEffects;
        pendingEffects = [];
        for (const eff of toRun) {
          if (typeof eff.prevCleanup === 'function') eff.prevCleanup();
          const cleanup = eff.create();
          eff.hook.cleanup = typeof cleanup === 'function' ? cleanup : null;
        }
      }
    } finally {
      rendering = false;
    }
  }

  const dispatcher = {
    useState(initial) {
      const idx = hookIndex++;
      if (!hooks[idx]) {
        const hook = {
          value: typeof initial === 'function' ? initial() : initial,
          setState: null,
        };
        hook.setState = (next) => {
          if (disposed) return;
          const value = typeof next === 'function' ? next(hook.value) : next;
          if (!Object.is(value, hook.value)) {
            hook.value = value;
            scheduleRender();
          }
        };
        hooks[idx] = hook;
      }
      return [hooks[idx].value, hooks[idx].setState];
    },

    useReducer(reducer, initArg, init) {
      const idx = hookIndex++;
      if (!hooks[idx]) {
        const hook = {
          value: init ? init(initArg) : initArg,
          dispatch: null,
        };
        hook.dispatch = (action) => {
          if (disposed) return;
          const next = reducer(hook.value, action);
          if (!Object.is(next, hook.value)) {
            hook.value = next;
            scheduleRender();
          }
        };
        hooks[idx] = hook;
      }
      return [hooks[idx].value, hooks[idx].dispatch];
    },

    useRef(initial) {
      const idx = hookIndex++;
      if (!hooks[idx]) hooks[idx] = { current: initial };
      return hooks[idx];
    },

    useMemo(factory, deps) {
      const idx = hookIndex++;
      const prev = hooks[idx];
      if (!prev || !depsEqual(prev.deps, deps)) {
        const next = { value: factory(), deps };
        hooks[idx] = next;
        return next.value;
      }
      return prev.value;
    },

    useCallback(callback, deps) {
      return dispatcher.useMemo(() => callback, deps);
    },

    useEffect(create, deps) {
      const idx = hookIndex++;
      const prev = hooks[idx];
      if (!prev) {
        const hook = { deps, cleanup: null };
        hooks[idx] = hook;
        pendingEffects.push({ hook, create, prevCleanup: null });
      } else if (!depsEqual(prev.deps, deps)) {
        const prevCleanup = prev.cleanup;
        prev.deps = deps;
        pendingEffects.push({ hook: prev, create, prevCleanup });
      }
    },

    useLayoutEffect(create, deps) {
      return dispatcher.useEffect(create, deps);
    },

    useInsertionEffect(create, deps) {
      return dispatcher.useEffect(create, deps);
    },

    useSyncExternalStore(subscribe, getSnapshot) {
      const idx = hookIndex++;
      let hook = hooks[idx];
      if (!hook) {
        hook = { value: undefined, getSnapshot, cleanup: null };
        hooks[idx] = hook;
      }
      hook.getSnapshot = getSnapshot;
      const snapshot = getSnapshot();
      hook.value = snapshot;
      dispatcher.useEffect(() => {
        const onStoreChange = () => {
          if (disposed) return;
          const next = hook.getSnapshot();
          if (!Object.is(next, hook.value)) {
            hook.value = next;
            scheduleRender();
          }
        };
        const unsubscribe = subscribe(onStoreChange);
        onStoreChange();
        return typeof unsubscribe === 'function' ? unsubscribe : undefined;
      }, [subscribe]);
      return snapshot;
    },

    useDebugValue() {},

    useId() {
      const idx = hookIndex++;
      return `y3-hook-${idx}`;
    },

    useDeferredValue(value) {
      return value;
    },

    useTransition() {
      return [false, (cb) => cb()];
    },
  };

  const handle = {
    get output() {
      return lastOutput;
    },
    get renderCount() {
      return renderCount;
    },
    rerender() {
      dirty = true;
      flush();
    },
    unmount() {
      if (disposed) return;
      disposed = true;
      for (const hook of hooks) {
        if (hook && typeof hook.cleanup === 'function') {
          try {
            hook.cleanup();
          } catch {
            // 卸载清理不掩盖测试主体断言
          }
          hook.cleanup = null;
        }
      }
      hooks = [];
      pendingEffects = [];
      activeHarnesses.delete(handle);
    },
  };

  activeHarnesses.add(handle);
  dirty = true;
  flush();
  return handle;
}

function installBrowserStubs() {
  if (domEnv) return domEnv;

  const pendingImages = [];
  const fileNameByDataUrl = new Map();
  let mockDataUrlSeq = 0;
  let domModalOpen = false;

  class MockFileReader {
    constructor() {
      this.result = null;
      this.error = null;
      this.onload = null;
      this.onerror = null;
      this.onabort = null;
      this.readyState = 0;
    }

    readAsDataURL(blob) {
      const mime = typeof blob?.type === 'string' && blob.type ? blob.type : 'image/png';
      const fileName = typeof blob?.name === 'string' ? blob.name : null;
      queueMicrotask(() => {
        this.readyState = 2;
        if (mime.startsWith('image/')) {
          // 相同 base64 负载附加唯一 fragment，区分并发图片会话的数据地址并回溯来源文件名
          mockDataUrlSeq += 1;
          this.result = `${VALID_PNG_DATA_URL}#mock-image-${mockDataUrlSeq}`;
        } else {
          this.result = `data:${mime};base64,AAAA`;
        }
        if (fileName && typeof this.result === 'string') {
          fileNameByDataUrl.set(this.result, fileName);
        }
        if (typeof this.onload === 'function') {
          this.onload.call(this, { target: this });
        }
      });
    }

    abort() {
      this.readyState = 2;
      if (typeof this.onabort === 'function') this.onabort.call(this, { target: this });
    }
  }

  class MockImage {
    constructor() {
      this.crossOrigin = undefined;
      this.decoding = 'auto';
      this.onload = null;
      this.onerror = null;
      this.naturalWidth = 0;
      this.naturalHeight = 0;
      this.width = 0;
      this.height = 0;
      this._src = '';
    }

    get src() {
      return this._src;
    }

    set src(value) {
      const next = String(value ?? '');
      this._src = next;
      // ingest.ts 在 releaseImage 时会赋空串中断，空串不入队；非空 src 挂起等待测试显式放行 onload
      if (next) {
        const fileName = fileNameByDataUrl.get(next) ?? null;
        fileNameByDataUrl.delete(next);
        pendingImages.push({ img: this, url: next, fileName });
      }
    }

    setAttribute() {}
    removeAttribute() {}
    addEventListener() {}
    removeEventListener() {}
    remove() {}
  }

  const makeElementStub = (tagName) => ({
    tagName: String(tagName).toUpperCase(),
    nodeName: String(tagName).toUpperCase(),
    nodeType: 1,
    style: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    setAttribute() {},
    getAttribute: () => null,
    removeAttribute() {},
    hasAttribute: () => false,
    addEventListener() {},
    removeEventListener() {},
    appendChild(child) { return child; },
    removeChild(child) { return child; },
    remove() {},
    focus() {},
    blur() {},
    click() {},
    querySelector: () => null,
    querySelectorAll: () => [],
  });

  const docTarget = new EventTarget();
  const documentStub = {
    nodeType: 9,
    readyState: 'complete',
    activeElement: null,
    body: makeElementStub('body'),
    documentElement: makeElementStub('html'),
    createElement: (tag) => makeElementStub(tag),
    createTextNode: (text) => ({ nodeType: 3, textContent: String(text) }),
    querySelector: (selector) => {
      if (
        domModalOpen &&
        typeof selector === 'string' &&
        (selector.includes('dialog') || selector.includes('aria-modal'))
      ) {
        return {
          tagName: 'DIV',
          nodeName: 'DIV',
          nodeType: 1,
          getAttribute: (name) => (name === 'aria-modal' ? 'true' : null),
          hasAttribute: (name) => name === 'open' || name === 'aria-modal',
        };
      }
      return null;
    },
    querySelectorAll: () => [],
    getElementById: () => null,
    addEventListener: docTarget.addEventListener.bind(docTarget),
    removeEventListener: docTarget.removeEventListener.bind(docTarget),
    dispatchEvent: docTarget.dispatchEvent.bind(docTarget),
  };

  const winTarget = new EventTarget();
  const windowStub = {
    document: documentStub,
    innerWidth: 1280,
    innerHeight: 800,
    devicePixelRatio: 1,
    location: {
      href: 'http://localhost/',
      origin: 'http://localhost',
      protocol: 'http:',
      host: 'localhost',
    },
    navigator: { userAgent: 'node-y3-regression', platform: 'MacIntel' },
    addEventListener: winTarget.addEventListener.bind(winTarget),
    removeEventListener: winTarget.removeEventListener.bind(winTarget),
    dispatchEvent: winTarget.dispatchEvent.bind(winTarget),
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    requestAnimationFrame: (cb) => setTimeout(() => cb(Date.now()), 16),
    cancelAnimationFrame: (id) => clearTimeout(id),
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    matchMedia: () => ({
      matches: false,
      media: '',
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
    }),
    vitrine: undefined,
  };
  windowStub.window = windowStub;
  windowStub.self = windowStub;

  defineDomGlobal('window', windowStub);
  defineDomGlobal('document', documentStub);
  defineDomGlobal('Image', MockImage);
  defineDomGlobal('FileReader', MockFileReader);

  domEnv = {
    windowStub,
    documentStub,
    pendingImages,
    setDomModalOpen(value) {
      domModalOpen = Boolean(value);
    },
  };
  return domEnv;
}

function cleanupAsyncRaceEnvironment() {
  for (const harness of Array.from(activeHarnesses)) {
    try {
      harness.unmount();
    } catch {
      // 清理阶段不抛错掩盖测试结果
    }
  }
  activeHarnesses.clear();

  if (domEnv) domEnv.pendingImages.length = 0;

  for (const [key, desc] of Array.from(domGlobalDescriptors.entries())) {
    try {
      if (desc) Object.defineProperty(globalThis, key, desc);
      else delete globalThis[key];
    } catch {
      // 忽略恢复失败并继续清理其余全局量
    }
  }
  domGlobalDescriptors.clear();
  domEnv = null;

  if (reactSharedInternals && reactSharedInternals.H) {
    reactSharedInternals.H = null;
  }

  try {
    textureCacheMod?.disposeMediaCache?.();
  } catch {
    // 媒体缓存清理失败不掩盖测试结果
  }
}

function makePngFile(name) {
  const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return new File([bytes], name, { type: 'image/png' });
}

function makeFileDataTransfer(file) {
  return {
    types: ['Files'],
    files: file ? [file] : [],
    items: file ? [{ kind: 'file', type: file.type, getAsFile: () => file }] : [],
    effectAllowed: 'copy',
    dropEffect: 'copy',
    getData: () => '',
    setData: () => {},
    clearData: () => {},
  };
}

function dispatchWindowDragEvent(type, dataTransfer) {
  assert.ok(domEnv, '派发 window 拖拽事件前必须先安装浏览器桩环境');
  const ev = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'dataTransfer', {
    value: dataTransfer,
    configurable: true,
    enumerable: true,
  });
  Object.defineProperty(ev, 'relatedTarget', {
    value: null,
    configurable: true,
    enumerable: true,
  });
  domEnv.windowStub.dispatchEvent(ev);
  return ev;
}

/**
 * 通过真实 window 事件驱动已挂载的 DropOverlay（内部为真实 useFileDrop + 真实 ingestFile），
 * 并把解码精确挂起在 MockImage.onload 之前返回。
 */
async function dropFileAndHoldDecode(file) {
  assert.ok(domEnv, '拖入文件并挂起解码前必须先安装浏览器桩环境');
  const pendingCountBefore = domEnv.pendingImages.length;
  const dt = makeFileDataTransfer(file);
  dispatchWindowDragEvent('dragenter', dt);
  dispatchWindowDragEvent('drop', dt);
  await waitForCondition(
    () =>
      Boolean(domEnv) &&
      (domEnv.pendingImages.some((entry) => entry.fileName === file.name) ||
        domEnv.pendingImages.length > pendingCountBefore),
    `拖入文件 ${file.name} 已进入真实 ingestFile 解码并挂起在图片 onload 前`,
  );
  return dt;
}

/**
 * 放行挂起的 MockImage 解码：
 * - 不传参数或仅传 { width, height }：放行全部挂起图片（与旧用法完全兼容），返回放行数量；
 * - 传 { fileName }（字符串或数组）、{ fileNames }、{ index }（当前挂起队列下标或数组）、{ indices }：
 *   只放行匹配项并保持其余挂起项留在 pendingImages 中，未匹配时不移除任何项；
 * - 也支持直接传字符串（按文件名）或数字（按下标）作为简写。
 */
function completeHeldImageDecodes(options = {}) {
  const opts =
    typeof options === 'string'
      ? { fileName: options }
      : typeof options === 'number'
        ? { index: options }
        : options ?? {};
  const width = opts.width ?? 1200;
  const height = opts.height ?? 1600;
  if (!domEnv) return 0;

  const pending = domEnv.pendingImages;
  const hasFilter =
    opts.fileName !== undefined ||
    opts.fileNames !== undefined ||
    opts.index !== undefined ||
    opts.indices !== undefined;

  let batch;
  if (hasFilter) {
    const toArray = (value) =>
      value === undefined ? [] : Array.isArray(value) ? value : [value];
    const names = new Set(
      [...toArray(opts.fileName), ...toArray(opts.fileNames)].filter(
        (name) => typeof name === 'string',
      ),
    );
    const indices = new Set(
      [...toArray(opts.index), ...toArray(opts.indices)].filter((idx) =>
        Number.isInteger(idx),
      ),
    );

    batch = pending.filter(
      (entry, idx) =>
        (entry.fileName !== null && names.has(entry.fileName)) || indices.has(idx),
    );
    const released = new Set(batch);
    for (let i = pending.length - 1; i >= 0; i -= 1) {
      if (released.has(pending[i])) pending.splice(i, 1);
    }
  } else {
    batch = pending.splice(0);
  }

  for (const entry of batch) {
    const { img } = entry;
    img.naturalWidth = width;
    img.naturalHeight = height;
    img.width = width;
    img.height = height;
    if (typeof img.onload === 'function') {
      img.onload.call(img, { type: 'load' });
    }
  }
  return batch.length;
}

function assertAssetOnlyInLibrary(newAssetName, assetCountBefore, label) {
  const st = getState();
  const matches = st.assets.filter((a) => a.name === newAssetName);
  assert.equal(matches.length, 1, `${label}：素材库中应恰好有 1 个名为 ${newAssetName} 的新素材`);
  assert.equal(
    st.assets.length,
    assetCountBefore + 1,
    `${label}：素材库 assets 长度必须 +1（只入库新增素材）`,
  );
  const newAssetId = matches[0].id;
  for (const obj of st.objects) {
    for (const [slotId, placement] of Object.entries(obj.media)) {
      assert.notEqual(
        placement?.assetId,
        newAssetId,
        `${label}：素材 ${newAssetId} 只入库，不得贴到对象 ${obj.id} 的槽位 ${slotId}`,
      );
    }
  }
  return matches[0];
}

function collectElements(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const child of node) collectElements(child, out);
    return out;
  }
  if (node.props && typeof node.props === 'object') {
    out.push(node);
    collectElements(node.props.children, out);
  }
  return out;
}

function elementText(node) {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(elementText).join('');
  if (typeof node === 'object' && node.props) return elementText(node.props.children);
  return '';
}

function findSlotImportButtons(renderedTree) {
  const elements = collectElements(renderedTree).filter(
    (el) => el.type === 'button' && typeof el.props?.onClick === 'function',
  );
  const byAriaBusy = elements.filter((el) =>
    Object.prototype.hasOwnProperty.call(el.props ?? {}, 'aria-busy'),
  );
  if (byAriaBusy.length > 0) return byAriaBusy;
  return elements.filter((el) => elementText(el).includes('导入新素材'));
}

function stripCodeComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
}

/**
 * 仅当 MediaSlotCard.tsx 无法在纯 Node 下经 Vite SSR 加载时触发的降级路径：
 * 对可直接调用的 store / placeAssetsIntoTarget 部分做真实行为断言，对异步槽位导入回调防护做严格源码契约断言，
 * 并通过 t.diagnostic 如实声明降级。
 */
async function runSlotImportFallbackStoreAndContract(t, phoneAId, assetA, componentLoadError) {
  const reasonText =
    componentLoadError instanceof Error
      ? `${componentLoadError.name}: ${componentLoadError.message}`
      : String(componentLoadError);
  t.diagnostic(
    `R2-ASYNC-03 降级说明：MediaSlotCard.tsx 未能经 Vite SSR 在纯 Node 加载（${reasonText}），` +
      '本用例的组件异步回调部分降级为「store 行为断言 + 去注释源码契约断言」；activeSlot/粘贴保护仍跑真实 store。',
  );

  getState().setActiveSlot({ objectId: phoneAId, slotId: 'screen' });
  const phoneBId = getState().duplicateObject(phoneAId);
  assert.ok(typeof phoneBId === 'string' && phoneBId !== phoneAId, '复制必须产生独立副本 B');
  assert.notEqual(getState().selectedObjectId, phoneAId, '复制后选中项不应停留在原件 A');
  assert.notEqual(getState().activeSlot?.objectId, phoneAId, 'duplicateObject 后 activeSlot 不得留在原件 A');

  const aMediaBeforePaste = structuredClone(getObjectById(phoneAId).media);
  const assetC = makeAsset({ name: 'r2-async-3-fallback-paste-C.png' });
  placeAssetsIntoTarget([assetC]);
  assert.deepEqual(
    getObjectById(phoneAId).media,
    aMediaBeforePaste,
    'activeSlot 未指向 A 时 placeAssetsIntoTarget([素材C]) 不会修改原件 A 的任何贴图',
  );
  assert.ok(getObjectById(phoneBId), '副本 B 仍存在');
  assert.ok(assetA.id, '原素材绑定有效');

  const cardPath = path.join(ROOT, 'src/ui/panels/inspector/MediaSlotCard.tsx');
  const storePath = path.join(ROOT, 'src/store/sceneStore.ts');
  const cardSrc = stripCodeComments(fs.readFileSync(cardPath, 'utf8'));
  const storeSrc = stripCodeComments(fs.readFileSync(storePath, 'utf8'));

  const handleIdx = cardSrc.search(/(?:const\s+handleImport\s*=|function\s+handleImport\s*\()/);
  assert.ok(handleIdx >= 0, 'MediaSlotCard.tsx 中必须存在槽位导入 handleImport');
  const handleSlice = cardSrc.slice(handleIdx, handleIdx + 4500);
  const awaitIdx = handleSlice.indexOf('await');
  assert.ok(awaitIdx >= 0, 'handleImport 必须包含异步导入 await');
  const postAwaitSlice = handleSlice.slice(awaitIdx);
  const componentGuarded =
    postAwaitSlice.includes('assignMedia') &&
    /selectedObjectId|sessionId|sessionToken|sessionRef|importSession|epoch|generation|requestId|importId|stale|cancelled|isCurrent/i.test(
      postAwaitSlice,
    );

  let setActiveIdx = storeSrc.search(/setActiveSlot\s*:\s*\(slot\)\s*=>/);
  if (setActiveIdx < 0) setActiveIdx = storeSrc.search(/setActiveSlot\s*\([^)]*\)\s*\{/);
  if (setActiveIdx < 0) setActiveIdx = storeSrc.search(/setActiveSlot\s*[:(]/);
  const setActiveSlice = setActiveIdx >= 0 ? storeSrc.slice(setActiveIdx, setActiveIdx + 800) : '';
  const storeGuarded =
    /s\.activeSlot\s*=/.test(setActiveSlice) &&
    (/selectedObjectId/.test(setActiveSlice) ||
      /epoch|generation|session|token|slotEpoch/i.test(setActiveSlice));

  assert.ok(
    componentGuarded || storeGuarded,
    '源码契约断言失败：MediaSlotCard.handleImport 异步完成后未做选中/会话时效防护，且 sceneStore.setActiveSlot 也无防串台校验',
  );
}

// ── R2-ASYNC-01 展台松手后、解码完成前选中手机 ──

test('R2-ASYNC-01 零槽位展台松手后解码完成前选中已贴图手机 A：手机 A 贴图与参数完全不变，素材只入库', async () => {
  try {
    resetSceneForTest();
    store().setState({ exportDialogOpen: false });

    const assetOrig = makeAsset({ name: 'y3-race1-phone-A-keep.png' });
    getState().addAssets([assetOrig]);

    const phoneAId = getState().addObject('device-phone-pro');
    getState().assignMedia(phoneAId, 'screen', assetOrig.id);
    getState().updatePlacement(phoneAId, 'screen', {
      fit: 'contain',
      zoom: 1.35,
      offsetX: 0.12,
      offsetY: -0.08,
      rotation: 14,
      opacity: 0.86,
    });

    const setId = getState().addObject('set-clay-arch');
    getState().selectObject(setId);
    getState().setActiveSlot(null);

    const setObj = getObjectById(setId);
    const setDef = requireModel(setObj.modelId);
    assert.equal(setDef.category, 'set', '前置自检：set-clay-arch 为 set 类');
    assert.equal(setDef.slots.length, 0, '前置自检：选中展台必须为 0 槽位');
    assert.equal(getState().selectedObjectId, setId, '前置自检：松手前选中的是零槽位展台');
    if (typeof dropOverlayMod.resolveDropTarget === 'function') {
      const planAtDrop = dropOverlayMod.resolveDropTarget(getState(), { kind: 'image' });
      assert.equal(
        planAtDrop.action,
        'library-only',
        '前置自检：零槽位展台选中时落点判定必须为「只入库」',
      );
    }

    const objectsBefore = structuredClone(getState().objects);
    const phoneMediaBefore = structuredClone(getObjectById(phoneAId).media);
    const assetCountBefore = getState().assets.length;

    installBrowserStubs();
    assert.equal(typeof dropOverlayMod.DropOverlay, 'function', 'DropOverlay.tsx 必须导出 DropOverlay');
    createHookHarness(() => dropOverlayMod.DropOverlay({}));

    const droppedFile = makePngFile(`${uniqueId('race1-drop')}.png`);
    await dropFileAndHoldDecode(droppedFile);

    // 关键交错点：解码尚未完成（新素材尚未入库），此时把选中从展台切到已贴图手机 A
    assert.equal(
      getState().assets.length,
      assetCountBefore,
      '前置自检：解码完成前新素材尚未进入素材库（确认解码被可控挂起）',
    );
    getState().selectObject(phoneAId);
    assert.equal(getState().selectedObjectId, phoneAId, '前置自检：解码完成前选中已切到手机 A');

    const completedCount = completeHeldImageDecodes();
    assert.ok(completedCount >= 1, '必须放行至少 1 个挂起的图片解码');
    await waitForCondition(
      () => getState().assets.some((a) => a.name === droppedFile.name),
      '解码完成后拖入素材进入素材库',
    );
    await drainAsyncWork();

    assertAssetOnlyInLibrary(droppedFile.name, assetCountBefore, 'R2-ASYNC-01 只入库校验');
    assert.deepEqual(
      getState().objects,
      objectsBefore,
      '松手时落点为只入库：后续选中手机 A 不得改变场景对象、不得新建样机，手机 A 贴图与全部参数完全不变',
    );
    assert.deepEqual(
      getObjectById(phoneAId).media,
      phoneMediaBefore,
      '手机 A 的 media（assetId、fit、zoom、offset、rotation、opacity 等）必须逐项不变',
    );
    assert.equal(
      getObjectById(phoneAId).media.screen?.assetId,
      assetOrig.id,
      '手机 A 的 screen 必须仍绑定原素材',
    );
  } finally {
    cleanupAsyncRaceEnvironment();
    restoreInitialState();
  }
});

// ── R2-ASYNC-02 手机 A 松手后、解码完成前选中手机 B ──

test('R2-ASYNC-02 手机 A 松手后解码完成前选中已贴图手机 B：B 的已有贴图绝不被覆盖（只入库或仍只作用于 A）', async () => {
  try {
    resetSceneForTest();
    store().setState({ exportDialogOpen: false });

    const assetA = makeAsset({ name: 'y3-race2-phone-A.png' });
    const assetB = makeAsset({ name: 'y3-race2-phone-B.png' });
    getState().addAssets([assetA, assetB]);

    // device-phone-pro 只有一个槽位 screen；两台手机 screen 均贴满，杜绝「B 还有空槽可填」干扰断言
    const phoneAId = getState().addObject('device-phone-pro');
    getState().assignMedia(phoneAId, 'screen', assetA.id);
    getState().updatePlacement(phoneAId, 'screen', { fit: 'cover', zoom: 1.2, offsetX: -0.05 });
    getState().setObjectParam(phoneAId, 'bodyColor', 'mist-blue');

    const phoneBId = getState().addObject('device-phone-pro');
    getState().assignMedia(phoneBId, 'screen', assetB.id);
    getState().updatePlacement(phoneBId, 'screen', {
      fit: 'contain',
      zoom: 1.4,
      offsetX: 0.18,
      offsetY: 0.09,
      rotation: -8,
      opacity: 0.9,
    });
    getState().setObjectParam(phoneBId, 'bodyColor', 'space-black');

    getState().selectObject(phoneAId);
    getState().setActiveSlot(null);

    assert.equal(getState().selectedObjectId, phoneAId, '前置自检：松手时选中手机 A');
    if (typeof dropOverlayMod.resolveDropTarget === 'function') {
      const planAtDrop = dropOverlayMod.resolveDropTarget(getState(), { kind: 'image' });
      assert.equal(planAtDrop.action, 'place', '前置自检：选中带槽位手机 A 时初始落点为贴槽');
      assert.equal(planAtDrop.objectId, phoneAId, '前置自检：松手瞬间解析出的目标对象必须是手机 A');
    }

    const bMediaBefore = structuredClone(getObjectById(phoneBId).media);
    const bParamsBefore = structuredClone(getObjectById(phoneBId).params);
    const objectIdsBefore = getState().objects.map((o) => o.id);
    const assetCountBefore = getState().assets.length;

    installBrowserStubs();
    createHookHarness(() => dropOverlayMod.DropOverlay({}));

    const droppedFile = makePngFile(`${uniqueId('race2-drop')}.png`);
    await dropFileAndHoldDecode(droppedFile);

    assert.equal(
      getState().assets.length,
      assetCountBefore,
      '前置自检：解码完成前新素材尚未入库（仍处于可控解码窗口内）',
    );
    getState().selectObject(phoneBId);
    assert.equal(getState().selectedObjectId, phoneBId, '前置自检：解码完成前选中已切到手机 B');

    assert.ok(completeHeldImageDecodes() >= 1, '必须放行挂起的图片解码');
    await waitForCondition(
      () => getState().assets.some((a) => a.name === droppedFile.name),
      '解码完成后素材进入素材库',
    );
    await drainAsyncWork();

    const st = getState();
    const newAssets = st.assets.filter((a) => a.name === droppedFile.name);
    assert.equal(newAssets.length, 1, '本次导入应恰好产生 1 个新素材');
    const newAssetId = newAssets[0].id;
    assert.equal(st.assets.length, assetCountBefore + 1, '素材库必须收入本次导入的素材');

    // 核心断言 1：B 的已有贴图与参数绝不被覆盖，且没有任何槽位绑定新素材
    const bAfter = getObjectById(phoneBId, 'R2-ASYNC-02 导入完成后手机 B');
    assert.deepEqual(
      bAfter.media,
      bMediaBefore,
      '手机 B 的全部 media（assetId 与摆放参数）必须完全不变，已有贴图绝不被覆盖',
    );
    assert.deepEqual(bAfter.params, bParamsBefore, '手机 B 的模型参数不得被修改');
    assert.equal(bAfter.media.screen?.assetId, assetB.id, '手机 B 的 screen 必须仍绑定原素材 assetB');

    // 核心断言 2：目标已变化后的允许结果——降级只入库，或仍只作用于手机 A；绝不新建/删除对象，绝不贴到 B
    assert.deepEqual(
      st.objects.map((o) => o.id),
      objectIdsBefore,
      '场景对象集合与顺序必须不变（不允许借目标变化新建默认样机或删除对象）',
    );
    const holdersOfNewAsset = [];
    for (const obj of st.objects) {
      for (const [slotId, placement] of Object.entries(obj.media)) {
        if (placement?.assetId === newAssetId) {
          holdersOfNewAsset.push(`${obj.id}:${slotId}`);
          assert.notEqual(obj.id, phoneBId, `新素材不得绑定到手机 B 的任何槽位（发现 ${obj.id}:${slotId}）`);
        }
      }
    }
    assert.ok(
      holdersOfNewAsset.every((entry) => entry.startsWith(`${phoneAId}:`)),
      `新素材要么只入库（0 槽位绑定），要么仍只作用于 A，实际绑定位置：${JSON.stringify(holdersOfNewAsset)}`,
    );
    const aAfter = getObjectById(phoneAId, 'R2-ASYNC-02 导入完成后手机 A');
    assert.ok(
      aAfter.media.screen?.assetId === assetA.id || aAfter.media.screen?.assetId === newAssetId,
      `若仍作用于 A，仅允许作用于 A 自身兼容槽位；A.screen 当前为 ${aAfter.media.screen?.assetId}`,
    );
  } finally {
    cleanupAsyncRaceEnvironment();
    restoreInitialState();
  }
});

// ── R2-ASYNC-03 A 启动槽位导入 → 复制得到 B → A 的异步导入完成 → 粘贴 ──

test('R2-ASYNC-03 A 槽位导入后复制得到 B、A 的异步导入晚到完成：activeSlot 不回 A，随后粘贴不改原件 A', async (t) => {
  try {
    resetSceneForTest();
    store().setState({ exportDialogOpen: false });

    // 在纯 Node（尚未安装 window/document 桩）下懒加载 MediaSlotCard.tsx，避免传递依赖在求值时误判浏览器环境
    let componentLoadError = null;
    if (!mediaSlotCardMod) {
      try {
        const mod = await viteServer.ssrLoadModule('/src/ui/panels/inspector/MediaSlotCard.tsx');
        if (typeof mod?.MediaSlotCard !== 'function') {
          throw new Error('模块未导出 MediaSlotCard 函数组件');
        }
        mediaSlotCardMod = mod;
      } catch (err) {
        componentLoadError = err;
        mediaSlotCardMod = null;
      }
    }

    const assetA = makeAsset({ name: 'y3-race3-original-A.png' });
    getState().addAssets([assetA]);
    const phoneAId = getState().addObject('device-phone-pro');
    getState().assignMedia(phoneAId, 'screen', assetA.id);
    getState().updatePlacement(phoneAId, 'screen', { fit: 'contain', zoom: 1.28, offsetX: 0.07 });
    getState().selectObject(phoneAId);

    if (!mediaSlotCardMod) {
      await runSlotImportFallbackStoreAndContract(t, phoneAId, assetA, componentLoadError);
      return;
    }

    const phoneADef = requireModel('device-phone-pro');
    const slotSpec = phoneADef.slots.find((s) => s.id === 'screen');
    assert.ok(slotSpec, '前置自检：device-phone-pro 存在 screen 槽位规格');

    installBrowserStubs();
    const openMediaDeferred = makeDeferred();
    let openMediaCalls = 0;
    const slotImportFileName = `${uniqueId('race3-slot-import')}.png`;

    domEnv.windowStub.vitrine = {
      isElectron: true,
      openMediaFiles: () => {
        openMediaCalls += 1;
        return openMediaDeferred.promise;
      },
      readFileAsDataUrl: async () => VALID_PNG_DATA_URL,
    };

    const harness = createHookHarness(() =>
      mediaSlotCardMod.MediaSlotCard({
        objectId: phoneAId,
        spec: slotSpec,
        placement: getObjectById(phoneAId).media.screen,
      }),
    );

    const previewButtons = collectElements(harness.output).filter(
      (el) => el.type === 'button' && typeof el.props?.['aria-expanded'] === 'boolean',
    );
    assert.equal(previewButtons.length, 1, 'MediaSlotCard 必须有唯一的预览/素材选择器开关按钮');
    assert.equal(previewButtons[0].props['aria-expanded'], false, '初始素材选择器未展开');
    previewButtons[0].props.onClick();

    assert.equal(
      findSlotImportButtons(harness.output).length,
      1,
      '展开选择器后必须能找到唯一的槽位「导入新素材」按钮',
    );
    const importButton = findSlotImportButtons(harness.output)[0];

    // 1) A 启动槽位导入：真实 handleImport → pickAndIngestMedia → window.vitrine.openMediaFiles（deferred 挂起）
    const importPromise = Promise.resolve(importButton.props.onClick());
    assert.equal(openMediaCalls, 1, '点击「导入新素材」必须调用一次 openMediaFiles 并进入异步等待');
    await drainAsyncWork(2);
    assert.equal(
      domEnv.pendingImages.length,
      0,
      '前置自检：文件选择 Promise 尚未放行时，流程应阻塞在选文件阶段、尚未开始解码',
    );

    // 2) 复制得到 B（在 A 的异步槽位导入尚未完成时执行）
    getState().setActiveSlot({ objectId: phoneAId, slotId: 'screen' });
    const phoneBId = getState().duplicateObject(phoneAId);
    assert.equal(typeof phoneBId, 'string', 'duplicateObject 必须返回副本 B 的 id');
    assert.notEqual(phoneBId, phoneAId, '副本 B 的 object.id 必须与原件 A 不同');
    assert.equal(getState().selectedObjectId, phoneBId, '复制后选中项必须是副本 B');
    assert.notEqual(
      getState().activeSlot?.objectId,
      phoneAId,
      '前置自检：duplicateObject 同步完成后 activeSlot 已离开原件 A',
    );

    // 3) A 的异步导入完成：先放行系统选文件结果，再放行图片解码，驱动 handleImport 在 duplicateObject 之后继续执行
    openMediaDeferred.resolve({
      canceled: false,
      files: [{ name: slotImportFileName, path: `/virtual/${slotImportFileName}`, size: 2048 }],
    });
    await waitForCondition(
      () => Boolean(domEnv) && domEnv.pendingImages.length >= 1,
      'openMediaFiles 放行后真实 ingestDataUrl 进入图片解码并可被挂起',
    );
    assert.notEqual(
      getState().activeSlot?.objectId,
      phoneAId,
      '前置自检：图片解码完成前 activeSlot 仍未回到 A（回调晚于复制完成）',
    );

    completeHeldImageDecodes();
    await withTimeout(importPromise, 4000, 'MediaSlotCard.handleImport 在复制后完成全部回调');
    await drainAsyncWork(3);

    // 核心断言 1：A 的异步导入回调（内部尝试 markActiveSlot / setActiveSlot 写回 A）执行后，activeSlot 不会回到 A
    const activeAfterLateImport = getState().activeSlot;
    assert.notEqual(
      activeAfterLateImport?.objectId,
      phoneAId,
      `A 的异步槽位导入晚于 duplicateObject 完成后，activeSlot 不得回到原件 A；实际 activeSlot=${JSON.stringify(activeAfterLateImport)}`,
    );

    // 核心断言 2：随后粘贴素材 C，placeAssetsIntoTarget([素材C]) 不会修改原件 A 的任何贴图
    const aMediaBeforePaste = structuredClone(getObjectById(phoneAId).media);
    const assetC = makeAsset({ name: `${uniqueId('race3-paste-C')}.png` });
    placeAssetsIntoTarget([assetC]);

    assert.deepEqual(
      getObjectById(phoneAId).media,
      aMediaBeforePaste,
      'activeSlot 串台被阻止后，随后 placeAssetsIntoTarget([素材C]) 不得修改原件 A 的任何贴图绑定或参数',
    );
    assert.equal(
      getObjectById(phoneAId).media.screen?.assetId === assetC.id,
      false,
      '原件 A 的 screen 绝不能被随后粘贴的素材 C 覆盖',
    );
    assert.ok(
      getState().assets.some((a) => a.id === assetC.id),
      '粘贴的素材 C 仍应正常进入素材库',
    );
  } finally {
    cleanupAsyncRaceEnvironment();
    restoreInitialState();
  }
});

// ── R2-ASYNC-04 弹窗打开时松手、解码完成前关闭弹窗 ──

test('R2-ASYNC-04 弹窗打开时松手、解码完成前关闭弹窗：素材只入库，场景对象与贴图零变化', async () => {
  try {
    resetSceneForTest();
    store().setState({ exportDialogOpen: false });

    const assetA = makeAsset({ name: 'y3-race4-phone-A-keep.png' });
    getState().addAssets([assetA]);
    const phoneAId = getState().addObject('device-phone-pro');
    getState().assignMedia(phoneAId, 'screen', assetA.id);
    getState().updatePlacement(phoneAId, 'screen', {
      fit: 'stretch',
      zoom: 1.12,
      offsetX: -0.14,
      offsetY: 0.06,
      rotation: 5,
      opacity: 0.95,
    });
    // 选中一台有兼容槽位的手机：若未在松手时锁定「弹窗中只入库」会话，关弹窗后解码完成就会错误贴到该手机
    getState().selectObject(phoneAId);
    getState().setActiveSlot(null);

    const objectsBefore = structuredClone(getState().objects);
    const textLayersBefore = structuredClone(getState().textLayers);
    const assetCountBefore = getState().assets.length;

    const env = installBrowserStubs();
    createHookHarness(() => dropOverlayMod.DropOverlay({}));

    // 同时置上 store 模态标志与 DOM 模态桩（两者在松手时均为「打开」，解码完成前同时关闭）
    store().setState({ exportDialogOpen: true });
    env.setDomModalOpen(true);

    assert.equal(getState().exportDialogOpen, true, '前置自检：松手时 store 模态标志为打开');
    assert.ok(
      env.documentStub.querySelector('dialog[open], [aria-modal="true"]'),
      '前置自检：松手时 DOM 模态查询确实能查到打开的模态（DOM 桩生效）',
    );
    if (typeof dropOverlayMod.resolveDropTarget === 'function') {
      const planAtDrop = dropOverlayMod.resolveDropTarget(getState(), { kind: 'image' });
      assert.equal(planAtDrop.action, 'library-only', '前置自检：弹窗打开时松手落点必须为只入库');
      assert.equal(planAtDrop.libraryOnlyReason, 'modal-open', '前置自检：只入库原因应为 modal-open');
    }

    const droppedFile = makePngFile(`${uniqueId('race4-drop')}.png`);
    await dropFileAndHoldDecode(droppedFile);

    // 松手后、解码完成前，弹窗一直处于打开状态；此刻确认素材尚未入库，再关闭弹窗
    assert.equal(
      getState().exportDialogOpen,
      true,
      '前置自检：从开始拖入解码到关闭弹窗前，模态始终处于打开状态',
    );
    assert.equal(getState().assets.length, assetCountBefore, '前置自检：解码完成前素材尚未入库');

    store().setState({ exportDialogOpen: false });
    env.setDomModalOpen(false);
    assert.equal(getState().exportDialogOpen, false, '前置自检：解码完成前 store 模态已关闭');
    assert.equal(
      env.documentStub.querySelector('dialog[open], [aria-modal="true"]'),
      null,
      '前置自检：解码完成前 DOM 模态也已关闭',
    );

    assert.ok(completeHeldImageDecodes() >= 1, '必须放行挂起的图片解码');
    await waitForCondition(
      () => getState().assets.some((a) => a.name === droppedFile.name),
      '解码完成后素材进入素材库',
    );
    await drainAsyncWork();

    assertAssetOnlyInLibrary(droppedFile.name, assetCountBefore, 'R2-ASYNC-04 弹窗会话只入库');
    assert.deepEqual(
      getState().objects,
      objectsBefore,
      '松手瞬间存在打开模态的导入会话，即使解码完成前关闭弹窗，场景全部对象与贴图也必须零变化',
    );
    assert.deepEqual(getState().textLayers, textLayersBefore, '场景文字图层不得变化');
    assert.equal(getObjectById(phoneAId).media.screen?.assetId, assetA.id, '手机 A screen 仍绑定原素材');
  } finally {
    cleanupAsyncRaceEnvironment();
    restoreInitialState();
  }
});

// ───────────────────────── R3 同槽位投放会话身份竞态（Z1 席位 same-slot-race-tests） ─────────────────────────

// ── R3-ASYNC-05 同一已占用槽位连续两次拖入，后一次先完成解码 ──

test('R3-ASYNC-05 同一已占用槽位连续两次拖入后一次先完成：先放行 P 贴上 P，后放行 V 时 A.screen 仍是 P（V 只入库）', async () => {
  try {
    resetSceneForTest();
    store().setState({ exportDialogOpen: false });

    const assetX = makeAsset({ name: 'z1-race5-original-X.png' });
    getState().addAssets([assetX]);

    const phoneAId = getState().addObject('device-phone-pro');
    getState().assignMedia(phoneAId, 'screen', assetX.id);
    getState().updatePlacement(phoneAId, 'screen', { fit: 'contain', zoom: 1.22, offsetX: 0.05 });
    getState().selectObject(phoneAId);
    getState().setActiveSlot(null);

    assert.equal(getObjectById(phoneAId).media.screen?.assetId, assetX.id, '前置自检：A.screen 初始绑定素材 X');
    assert.equal(getState().selectedObjectId, phoneAId, '前置自检：松手时选中手机 A');
    assert.equal(getState().activeSlot, null, '前置自检：松手时 activeSlot 为空，由选中对象规则直达 A.screen');
    if (typeof dropOverlayMod.resolveDropTarget === 'function') {
      const planAtDrop = dropOverlayMod.resolveDropTarget(getState(), { kind: 'image' });
      assert.equal(planAtDrop.action, 'place', '前置自检：两次松手落点均为贴槽 place');
      assert.equal(planAtDrop.objectId, phoneAId, '前置自检：松手目标对象为手机 A');
      assert.equal(planAtDrop.slotId, 'screen', '前置自检：松手目标槽位为 A.screen');
      assert.equal(planAtDrop.replaced, true, '前置自检：目标槽位已占用，计划为替换');
    }

    const objectIdsBefore = getState().objects.map((o) => o.id);
    const assetCountBefore = getState().assets.length;

    installBrowserStubs();
    assert.equal(typeof dropOverlayMod.DropOverlay, 'function', 'DropOverlay.tsx 必须导出 DropOverlay');
    createHookHarness(() => dropOverlayMod.DropOverlay({}));

    // V / P 均由可控 MockImage 解码队列驱动（A.screen accept=both 同样接受图片），可精确按文件分别放行
    const slowFileV = makePngFile(`${uniqueId('r3-race5-slow-V')}.png`);
    const fastFileP = makePngFile(`${uniqueId('r3-race5-fast-P')}.png`);

    await dropFileAndHoldDecode(slowFileV);
    await dropFileAndHoldDecode(fastFileP);

    assert.equal(getState().assets.length, assetCountBefore, '前置自检：两次拖入均仍在解码窗口内，素材尚未入库');
    assert.ok(
      domEnv.pendingImages.some((entry) => entry.fileName === slowFileV.name) &&
        domEnv.pendingImages.some((entry) => entry.fileName === fastFileP.name),
      '前置自检：慢文件 V 与快文件 P 的图片解码同时挂起且可按文件名区分',
    );

    // 1) 先单独放行快文件 P：P 应成功贴上已占用（原绑定 X）的 A.screen
    assert.equal(
      completeHeldImageDecodes({ fileName: fastFileP.name }),
      1,
      '必须恰好放行快文件 P 的 1 个图片解码',
    );
    await waitForCondition(
      () => getState().assets.some((a) => a.name === fastFileP.name),
      '快文件 P 解码完成后进入素材库',
    );
    await drainAsyncWork();

    const pAssets = getState().assets.filter((a) => a.name === fastFileP.name);
    assert.equal(pAssets.length, 1, '素材库中应恰好有 1 个快文件 P');
    const pAssetId = pAssets[0].id;
    assert.equal(
      getObjectById(phoneAId).media.screen?.assetId,
      pAssetId,
      '先完成解码的快文件 P 必须先成功贴到 A.screen（替换原素材 X）',
    );
    assert.equal(getState().assets.length, assetCountBefore + 1, 'P 完成后素材库净增 1 个素材');

    // 确认 V 未被连带放行，仍处于解码挂起状态
    assert.equal(domEnv.pendingImages.length, 1, '放行 P 后挂起队列中应只剩慢文件 V');
    assert.equal(domEnv.pendingImages[0]?.fileName, slowFileV.name, '剩余挂起解码必须属于慢文件 V');
    assert.equal(
      getState().assets.some((a) => a.name === slowFileV.name),
      false,
      '慢文件 V 此时尚未解码完成、尚未入库',
    );

    // 2) 再放行慢文件 V：松手时 V 看到的目标是 A.screen（绑 X），但提交时该槽位已绑 P（targetAssetId 已变）
    assert.equal(
      completeHeldImageDecodes({ fileName: slowFileV.name }),
      1,
      '必须恰好放行慢文件 V 的 1 个图片解码',
    );
    await waitForCondition(
      () => getState().assets.some((a) => a.name === slowFileV.name),
      '慢文件 V 解码完成后进入素材库',
    );
    await drainAsyncWork();

    assertAssetOnlyInLibrary(slowFileV.name, assetCountBefore + 1, 'R3-ASYNC-05 晚完成慢文件 V 只入库');
    assert.equal(
      getObjectById(phoneAId).media.screen?.assetId,
      pAssetId,
      '核心断言：A.screen 必须仍是先完成的快文件 P，不得被后完成的慢文件 V 覆盖',
    );
    assertPlacementCount(getObjectById(phoneAId), pAssetId, 1, '快文件 P 在手机 A 上的绑定次数');
    assert.deepEqual(
      getState().objects.map((o) => o.id),
      objectIdsBefore,
      '场景对象集合与顺序必须不变（不得新建默认样机或删除对象）',
    );
  } finally {
    cleanupAsyncRaceEnvironment();
    restoreInitialState();
  }
});

// ── R3-ASYNC-06 解码期间手动替换同槽位素材为 Y ──

test('R3-ASYNC-06 解码期间手动替换同槽位素材：A.screen 从 X 手动 assignMedia 换成 Y 后放行旧拖入解码，A.screen 仍是 Y', async () => {
  try {
    resetSceneForTest();
    store().setState({ exportDialogOpen: false });

    const assetX = makeAsset({ name: 'z1-race6-original-X.png' });
    const assetY = makeAsset({ name: 'z1-race6-manual-Y.png' });
    getState().addAssets([assetX, assetY]);

    const phoneAId = getState().addObject('device-phone-pro');
    getState().assignMedia(phoneAId, 'screen', assetX.id);
    getState().updatePlacement(phoneAId, 'screen', {
      fit: 'contain',
      zoom: 1.18,
      offsetX: -0.06,
      offsetY: 0.03,
      rotation: 4,
      opacity: 0.92,
    });
    getState().selectObject(phoneAId);
    getState().setActiveSlot(null);

    assert.equal(getObjectById(phoneAId).media.screen?.assetId, assetX.id, '前置自检：拖入前 A.screen 绑定素材 X');
    assert.equal(getState().selectedObjectId, phoneAId, '前置自检：拖入时选中手机 A');
    assert.equal(getState().activeSlot, null, '前置自检：拖入时 activeSlot 为空');
    if (typeof dropOverlayMod.resolveDropTarget === 'function') {
      const planAtDrop = dropOverlayMod.resolveDropTarget(getState(), { kind: 'image' });
      assert.equal(planAtDrop.action, 'place', '前置自检：松手落点为贴槽 place');
      assert.equal(planAtDrop.objectId, phoneAId, '前置自检：松手目标对象为手机 A');
      assert.equal(planAtDrop.slotId, 'screen', '前置自检：松手目标槽位为 A.screen');
      assert.equal(planAtDrop.replaced, true, '前置自检：松手时计划替换原素材 X');
    }

    const assetCountBefore = getState().assets.length;
    const objectCountBefore = getState().objects.length;

    installBrowserStubs();
    createHookHarness(() => dropOverlayMod.DropOverlay({}));

    const droppedFile = makePngFile(`${uniqueId('r3-race6-manual-replace')}.png`);
    await dropFileAndHoldDecode(droppedFile);

    assert.equal(getState().assets.length, assetCountBefore, '前置自检：解码完成前新拖入素材尚未入库');
    assert.equal(getObjectById(phoneAId).media.screen?.assetId, assetX.id, '前置自检：手动替换前 A.screen 仍为 X');

    // 关键交错点：解码仍挂起时，用户手动把同一槽位从 X 换成 Y
    getState().assignMedia(phoneAId, 'screen', assetY.id);
    assert.equal(
      getObjectById(phoneAId).media.screen?.assetId,
      assetY.id,
      '前置自检：手动 assignMedia 已将 A.screen 从 X 换成 Y',
    );
    assert.equal(getState().selectedObjectId, phoneAId, '前置自检：手动换图后选中对象仍为手机 A');
    const mediaAfterManualAssign = structuredClone(getObjectById(phoneAId).media);

    assert.equal(
      completeHeldImageDecodes({ fileName: droppedFile.name }),
      1,
      '必须放行挂起的图片解码',
    );
    await waitForCondition(
      () => getState().assets.some((a) => a.name === droppedFile.name),
      '放行解码后新拖入素材进入素材库',
    );
    await drainAsyncWork();

    assertAssetOnlyInLibrary(droppedFile.name, assetCountBefore, 'R3-ASYNC-06 旧拖入会话降级只入库');
    assert.equal(
      getObjectById(phoneAId).media.screen?.assetId,
      assetY.id,
      '核心断言：A.screen 必须仍是手动换入的素材 Y，不得被解码期间启动的旧会话覆盖',
    );
    assert.deepEqual(
      getObjectById(phoneAId).media,
      mediaAfterManualAssign,
      'A.screen 的绑定与全部摆放参数必须保持手动替换为 Y 之后的状态',
    );
    assert.equal(getState().objects.length, objectCountBefore, '场景对象数量不变');
    assert.ok(
      getState().assets.some((a) => a.id === assetX.id) && getState().assets.some((a) => a.id === assetY.id),
      '原素材 X 与手动换入素材 Y 均保留在素材库中',
    );
  } finally {
    cleanupAsyncRaceEnvironment();
    restoreInitialState();
  }
});

// ── R3-ASYNC-07 解码期间同 ID 对象切到共用 screen 槽位的其它模型 ──

test('R3-ASYNC-07 解码期间同 ID 对象切到共用 screen 的平板：新素材只入库不贴到平板，平板 screen 保持迁移后的 X', async () => {
  try {
    resetSceneForTest();
    store().setState({ exportDialogOpen: false });

    const phoneDef = requireModel('device-phone-pro');
    const tabletDef = requireModel('device-tablet-pro');
    const phoneScreen = phoneDef.slots.find((s) => s.id === 'screen');
    const tabletScreen = tabletDef.slots.find((s) => s.id === 'screen');
    assert.ok(phoneScreen, '前置自检：device-phone-pro 存在 screen 槽位');
    assert.ok(
      tabletScreen && (tabletScreen.accept === 'both' || tabletScreen.accept === 'image'),
      '前置自检：device-tablet-pro 存在同名 screen 槽位且同样接受图片',
    );

    const assetX = makeAsset({ name: 'z1-race7-phone-original-X.png' });
    getState().addAssets([assetX]);

    const phoneAId = getState().addObject('device-phone-pro');
    getState().assignMedia(phoneAId, 'screen', assetX.id);
    getState().updatePlacement(phoneAId, 'screen', { fit: 'cover', zoom: 1.12, offsetY: 0.04 });
    getState().selectObject(phoneAId);
    getState().setActiveSlot(null);

    assert.equal(getObjectById(phoneAId).modelId, 'device-phone-pro', '前置自检：对象初始模型为 device-phone-pro');
    assert.equal(getObjectById(phoneAId).media.screen?.assetId, assetX.id, '前置自检：手机 screen 初始绑定 X');
    assert.equal(getState().selectedObjectId, phoneAId, '前置自检：松手时选中手机 A');
    assert.equal(getState().activeSlot, null, '前置自检：松手时 activeSlot 为空');
    if (typeof dropOverlayMod.resolveDropTarget === 'function') {
      const planAtDrop = dropOverlayMod.resolveDropTarget(getState(), { kind: 'image' });
      assert.equal(planAtDrop.action, 'place', '前置自检：松手落点为贴槽 place');
      assert.equal(planAtDrop.objectId, phoneAId, '前置自检：松手目标对象为手机 A');
      assert.equal(planAtDrop.slotId, 'screen', '前置自检：松手目标槽位为 screen');
      assert.equal(planAtDrop.replaced, true, '前置自检：松手时计划替换已占用 screen 的 X');
    }

    const assetCountBefore = getState().assets.length;
    const objectIdsBefore = getState().objects.map((o) => o.id);

    installBrowserStubs();
    createHookHarness(() => dropOverlayMod.DropOverlay({}));

    const droppedFile = makePngFile(`${uniqueId('r3-race7-model-switch')}.png`);
    await dropFileAndHoldDecode(droppedFile);

    assert.equal(getState().assets.length, assetCountBefore, '前置自检：解码完成前新素材尚未入库');

    // 关键交错点：解码仍挂起时，同一 object.id 从手机原地切换为平板，X 迁移到平板同名 screen
    getState().switchObjectModel(phoneAId, 'device-tablet-pro');

    const switchedObj = getObjectById(phoneAId, 'switchObjectModel 后同 ID 对象');
    assert.equal(switchedObj.id, phoneAId, '前置自检：切换模型后 object.id 不变');
    assert.equal(
      switchedObj.modelId,
      'device-tablet-pro',
      '前置自检：模型已实际切换为 device-tablet-pro（不是拒绝切换）',
    );
    assert.equal(
      switchedObj.media.screen?.assetId,
      assetX.id,
      '前置自检：原手机 screen 的 X 已迁移到平板同名 screen 槽位',
    );
    assert.equal(getState().selectedObjectId, phoneAId, '前置自检：切模型后选中对象仍是同一 object.id');
    const mediaAfterSwitch = structuredClone(switchedObj.media);

    assert.equal(
      completeHeldImageDecodes({ fileName: droppedFile.name }),
      1,
      '必须放行挂起的图片解码',
    );
    await waitForCondition(
      () => getState().assets.some((a) => a.name === droppedFile.name),
      '放行解码后拖入素材进入素材库',
    );
    await drainAsyncWork();

    assertAssetOnlyInLibrary(droppedFile.name, assetCountBefore, 'R3-ASYNC-07 切到平板后的旧会话只入库');
    const tabletAfter = getObjectById(phoneAId, '导入完成后同 ID 平板对象');
    assert.equal(tabletAfter.modelId, 'device-tablet-pro', '模型必须保持用户切换后的 device-tablet-pro');
    assert.equal(
      tabletAfter.media.screen?.assetId,
      assetX.id,
      '核心断言：平板的 screen 必须保持从手机迁移过来的素材 X，不得被旧会话贴入的新素材覆盖',
    );
    assert.deepEqual(
      tabletAfter.media,
      mediaAfterSwitch,
      '平板全部槽位绑定与摆放参数必须保持切换模型后的状态',
    );
    assert.deepEqual(
      getState().objects.map((o) => o.id),
      objectIdsBefore,
      '场景对象集合与顺序不变（仍为同一 object.id，不新建或删除对象）',
    );
    assert.ok(
      getState().assets.some((a) => a.id === assetX.id),
      '原素材 X 仍保留在素材库中',
    );
  } finally {
    cleanupAsyncRaceEnvironment();
    restoreInitialState();
  }
});
