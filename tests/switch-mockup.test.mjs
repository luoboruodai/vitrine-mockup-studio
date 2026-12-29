/**
 * Vitrine 1.1.0 点击切换样机行为回归测试（对应 .crew-vitrine-ux2.md 八席契约第五节，R8 席位 switch-guard-tests）
 *
 * 覆盖范围（严格按契约第五节与主控给定目标状态断言，不因实现尚未落盘而放宽）：
 *  1. 契约接口：SceneStoreState 提供 switchObjectModel / switchPrimaryMockup / activeSlot / setActiveSlot；
 *  2. 切换不增加对象数：单对象场景 switchPrimaryMockup 另一个非 set 模型，objects.length 仍为 1；
 *  3. 保留 object.id、数组位置与 selectedObjectId（含多对象场景中选中非首位对象）；
 *  4. 贴图迁移：
 *     - 手机 screen 绑定素材后切到折叠屏（device-phone-duo / device-phone-flip）不丢图，落到兼容且宽高比最接近的槽位；
 *     - 同名槽位 ID 优先（手机 screen → 笔记本 screen）；
 *     - 槽位 ID 不同时按「同类型兼容槽位中 aspect 最接近者」迁移，且不会把同一素材摊进所有槽位；
 *  5. 保留用户改名、自定义 transform 与可见性（switchPrimaryMockup 与 switchObjectModel 均覆盖）；
 *  6. set-* 展台规则：场景只有带图手机时切 set-* 不替换手机而是追加展台；再次切其它 set-* 替换已有展台而非继续追加；
 *     即使当前选中项是带图手机，切 set-* 也只替换已有展台、绝不动主产品；
 *  7. 非 set 主样机切换目标优先级：选中的非 set 对象 → 场景中第一个非 set 对象 → 仅当场景没有任何非 set 主产品时才 addObject；
 *  8. 显式 addObject 仍使 objects.length 严格 +1（含连续添加与显式添加 set-*）；
 *  9. 自动取景：在 focusDistance 差异很大的模型间切换（手表 20cm ⇄ 街头广告牌 420cm），
 *     相机 position 更新、position↔target 取景距离随之大幅调整，不再停留在旧模型距离。
 *
 * 加载方式说明（与 tests/media-gate.test.mjs、tests/registry.test.mjs 一致）：
 *  - 模型注册表包含 .tsx 组件，直接 Node import sceneStore.ts 会报 ERR_UNKNOWN_FILE_EXTENSION；
 *  - 故统一通过 Vite ssrLoadModule（middlewareMode，不监听端口、不启动 Electron）加载 useSceneStore 与 registry，
 *    保证 store 与模型定义处于同一个 Vite SSR 模块实例中；
 *  - 不读写真实文件系统或网络，素材 url 仅使用保留域 `.invalid` 字符串，不触发真实媒体解码。
 *
 * 验证边界：按席位铁律，本席仅执行 node --check 语法检查，未运行 node --test / npm test；
 * 测试执行与通过结论由主控在 Wave 2 合并收口时统一验证。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let viteServer;
let sceneStoreMod;
let registryMod;
let savedInitialState = null;

const store = () => sceneStoreMod.useSceneStore;
const getState = () => store().getState();

function restoreInitialState() {
  if (savedInitialState && sceneStoreMod?.useSceneStore) {
    store().setState({ ...savedInitialState });
  }
}

function resetSceneForTest() {
  getState().resetScene();
  store().setState({
    assets: [],
    toasts: [],
    selectedObjectId: null,
    selectedTextId: null,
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

  const s = getState();
  savedInitialState = {
    objects: s.objects,
    assets: s.assets,
    camera: s.camera,
    selectedObjectId: s.selectedObjectId,
    selectedTextId: s.selectedTextId,
    toasts: s.toasts,
  };
});

test.afterEach(() => {
  restoreInitialState();
});

test.after(async () => {
  restoreInitialState();
  await viteServer?.close();
});

// ───────────────────────── 测试辅助 ─────────────────────────

let seq = 0;
function uniqueId(prefix) {
  seq += 1;
  return `r8-${prefix}-${seq}-${Math.random().toString(36).slice(2, 8)}`;
}

function makeImageAsset(overrides = {}) {
  return {
    id: uniqueId('asset'),
    name: 'switch-artwork.png',
    kind: 'image',
    url: `https://example.invalid/${uniqueId('img')}.png`,
    width: 1200,
    height: 1600,
    ...overrides,
  };
}

function requireModel(modelId) {
  const def = registryMod.getModel(modelId);
  assert.ok(def, `模型注册表中必须存在 ${modelId}`);
  return def;
}

function requireSwitchApi() {
  const st = getState();
  assert.equal(
    typeof st.switchPrimaryMockup,
    'function',
    'SceneStoreState 必须实现 switchPrimaryMockup(modelId)（.crew-vitrine-ux2.md 第五节）',
  );
  assert.equal(
    typeof st.switchObjectModel,
    'function',
    'SceneStoreState 必须实现 switchObjectModel(objectId, modelId)（.crew-vitrine-ux2.md 第五节）',
  );
  assert.equal(typeof st.addObject, 'function', 'SceneStoreState 必须保留 addObject 显式添加接口');
  return st;
}

/** 按契约「同槽位 ID → 同类型槽位中 aspect 最接近者」计算期望目标槽位 ID */
function expectedTargetSlotId(targetModelId, sourceSlotId, sourceAspect, assetKind) {
  const def = requireModel(targetModelId);
  const compatible = def.slots.filter((s) => s.accept === 'both' || s.accept === assetKind);
  assert.ok(compatible.length > 0, `前置自检：目标模型 ${targetModelId} 必须存在兼容 ${assetKind} 的槽位`);

  if (compatible.some((s) => s.id === sourceSlotId)) return sourceSlotId;

  const byLinear = [...compatible].sort(
    (a, b) => Math.abs(a.aspect - sourceAspect) - Math.abs(b.aspect - sourceAspect),
  )[0];
  const byLogRatio = [...compatible].sort(
    (a, b) =>
      Math.abs(Math.log(a.aspect / sourceAspect)) - Math.abs(Math.log(b.aspect / sourceAspect)),
  )[0];
  assert.equal(
    byLinear.id,
    byLogRatio.id,
    `前置自检：样例所选目标槽位在两种常见 aspect 距离度量下应一致（${byLinear.id} vs ${byLogRatio.id}），避免测试本身存在度量歧义`,
  );
  return byLinear.id;
}

function assertPlacementAssetId(obj, slotId, assetId, label) {
  assert.ok(
    Object.prototype.hasOwnProperty.call(obj.media, slotId),
    `${label}：对象 media 中应包含目标槽位 ${slotId}（实际键：${Object.keys(obj.media).join(', ')}）`,
  );
  assert.equal(
    obj.media[slotId]?.assetId,
    assetId,
    `${label}：槽位 ${slotId} 的 assetId 应为 ${assetId}，实际为 ${obj.media[slotId]?.assetId}`,
  );
}

function assertAssetBoundOnce(obj, assetId, expectedSlotId, label) {
  const holders = Object.keys(obj.media).filter((k) => obj.media[k]?.assetId === assetId);
  assert.deepEqual(
    holders,
    [expectedSlotId],
    `${label}：素材 ${assetId} 应只绑定在期望槽位 ${expectedSlotId}（既不丢失也不摊到多个槽位），实际持有槽位为 ${JSON.stringify(holders)}`,
  );
}

function viewDistance(camera) {
  const [px, py, pz] = camera.position;
  const [tx, ty, tz] = camera.target;
  return Math.hypot(px - tx, py - ty, pz - tz);
}

function assertFiniteVec3(v, label) {
  assert.ok(Array.isArray(v) && v.length === 3, `${label} 必须是长度为 3 的数组，实际 ${JSON.stringify(v)}`);
  for (const n of v) {
    assert.ok(typeof n === 'number' && Number.isFinite(n), `${label} 必须全为有限数值，实际 ${JSON.stringify(v)}`);
  }
}

// ───────────────────────── 1. 契约接口存在性 ─────────────────────────

test('契约接口：SceneStoreState 提供 switchObjectModel / switchPrimaryMockup / activeSlot / setActiveSlot', () => {
  const st = requireSwitchApi();
  assert.equal(typeof st.setActiveSlot, 'function', 'SceneStoreState 必须提供 setActiveSlot');

  st.setActiveSlot(null);
  assert.equal(getState().activeSlot, null, 'setActiveSlot(null) 后 activeSlot 应为 null');

  // 不存在的对象应被拒绝写入（setActiveSlot 校验对象与槽位真实存在）
  st.setActiveSlot({ objectId: 'obj-demo', slotId: 'screen' });
  assert.equal(getState().activeSlot, null, '不存在的对象不应写入 activeSlot');

  const realId = getState().addObject('device-phone-pro');
  const slotRef = { objectId: realId, slotId: 'screen' };
  st.setActiveSlot(slotRef);
  assert.deepEqual(getState().activeSlot, slotRef, 'setActiveSlot 应记录当前选中对象的有效槽位');

  // 归属校验：已选中 realId 时，写入其它对象的槽位应被拒绝且保持原值
  const otherId = getState().addObject('device-watch-ultra');
  getState().selectObject(realId);
  st.setActiveSlot(slotRef);
  st.setActiveSlot({ objectId: otherId, slotId: 'face' });
  assert.deepEqual(getState().activeSlot, slotRef, '非当前选中对象的槽位不应抢占 activeSlot');

  st.setActiveSlot(null);
  assert.equal(getState().activeSlot, null, '再次 setActiveSlot(null) 后 activeSlot 应清空为 null');
});

// ───────────────────────── 2. 切换不增加对象数 ─────────────────────────

test('切换不增加对象数：单对象场景 switchPrimaryMockup 非 set 模型后 objects.length 仍为 1', () => {
  requireSwitchApi();
  resetSceneForTest();

  const phoneId = getState().addObject('device-phone-pro');
  assert.equal(getState().objects.length, 1, '前置自检：初始场景应有 1 个对象');

  const targets = [
    'device-watch-ultra',
    'print-poster-hand',
    'print-magazine-open',
    'device-laptop-pro',
  ];
  for (const modelId of targets) {
    const def = requireModel(modelId);
    assert.notEqual(def.category, 'set', `前置自检：${modelId} 必须为非 set 模型`);

    getState().switchPrimaryMockup(modelId);
    const { objects } = getState();
    assert.equal(
      objects.length,
      1,
      `切换到非 set 模型 ${modelId} 后 objects.length 必须仍为 1（不得叠加新对象），实际为 ${objects.length}`,
    );
    assert.equal(objects[0].modelId, modelId, `切换后 objects[0].modelId 应变为 ${modelId}`);
    assert.equal(objects[0].id, phoneId, `切换后唯一对象 id 应保持为 ${phoneId}`);
  }
});

// ───────────────────────── 3. 保留 object.id、数组位置与 selectedObjectId ─────────────────────────

test('保留 object.id 与 selectedObjectId：单对象切换后 objects[0].id 与 selectedObjectId 不变', () => {
  requireSwitchApi();
  resetSceneForTest();

  const id = getState().addObject('device-phone-pro');
  const selectedBefore = getState().selectedObjectId;
  assert.equal(selectedBefore, id, '前置自检：addObject 后应选中新建对象');

  getState().switchPrimaryMockup('print-poster-wall');

  const st = getState();
  assert.equal(st.objects.length, 1);
  assert.equal(st.objects[0].id, id, '切换后 objects[0].id 必须与切换前相同（原地换模型而非新建删除）');
  assert.equal(st.selectedObjectId, selectedBefore, '切换后 selectedObjectId 必须保持不变');
});

test('保留数组位置：多对象场景中切换选中项，所有对象 id 顺序与 selectedObjectId 不变', () => {
  requireSwitchApi();
  resetSceneForTest();

  const idA = getState().addObject('device-phone-pro');
  const idB = getState().addObject('device-laptop-pro');
  const idC = getState().addObject('print-poster-hand');
  const expectedOrder = [idA, idB, idC];
  assert.equal(new Set(expectedOrder).size, 3, '前置自检：三个对象 id 应互不相同');

  // 选中非首位对象（索引 1）切换
  getState().selectObject(idB);
  getState().switchPrimaryMockup('device-watch-ultra');

  let st = getState();
  assert.equal(st.objects.length, 3, '多对象切换后 objects.length 不得增加');
  assert.deepEqual(
    st.objects.map((o) => o.id),
    expectedOrder,
    '多对象切换后所有对象 id 及其数组位置必须原样保留',
  );
  assert.equal(st.objects[1].modelId, 'device-watch-ultra', '被选中对象（索引 1）的模型应被替换');
  assert.equal(st.objects[0].modelId, 'device-phone-pro', '未选中的 objects[0] 不应被误改');
  assert.equal(st.objects[2].modelId, 'print-poster-hand', '未选中的 objects[2] 不应被误改');
  assert.equal(st.selectedObjectId, idB, '切换非首位选中对象后 selectedObjectId 应保持不变');

  // 再切回首位对象（索引 0），确认不会覆盖上一步在索引 1 切换出的模型
  st.selectObject(idA);
  st.switchPrimaryMockup('print-business-card');

  st = getState();
  assert.equal(st.objects.length, 3);
  assert.deepEqual(st.objects.map((o) => o.id), expectedOrder, '二次切换后 id 与数组位置仍须保持不变');
  assert.equal(st.objects[0].modelId, 'print-business-card');
  assert.equal(st.objects[0].id, idA, '切回 objects[0] 时 objects[0].id 与切换前相同');
  assert.equal(st.objects[1].modelId, 'device-watch-ultra', '索引 1 已切换的模型应保持不变');
  assert.equal(st.selectedObjectId, idA, 'selectedObjectId 应保持为 idA');
});

test('switchObjectModel(objectId, modelId)：只原地替换指定 objectId，不改动其它对象或其位置', () => {
  requireSwitchApi();
  resetSceneForTest();

  const firstId = getState().addObject('device-phone-pro');
  const secondId = getState().addObject('device-tablet-pro');
  getState().selectObject(firstId);

  getState().switchObjectModel(secondId, 'device-watch-ultra');

  const st = getState();
  assert.equal(st.objects.length, 2, 'switchObjectModel 不得改变对象数量');
  assert.deepEqual(
    st.objects.map((o) => o.id),
    [firstId, secondId],
    'switchObjectModel 后数组内各位置 id 必须保持不变',
  );
  assert.equal(st.objects[0].modelId, 'device-phone-pro', '非目标对象 objects[0] 的模型不应被替换');
  assert.equal(st.objects[1].modelId, 'device-watch-ultra', '指定 objectId 对应对象应切换为目标模型');
});

// ───────────────────────── 4. 贴图迁移 ─────────────────────────

test('贴图迁移：手机 screen 绑定素材后切换到横向折叠屏 device-phone-duo，素材不丢失并落到最接近槽位', () => {
  requireSwitchApi();
  resetSceneForTest();

  const asset = makeImageAsset({ name: 'duo-artwork.png', width: 1170, height: 2532 });
  getState().addAssets([asset]);

  const phoneId = getState().addObject('device-phone-pro');
  getState().assignMedia(phoneId, 'screen', asset.id);
  assert.equal(getState().objects[0].media.screen?.assetId, asset.id, '前置自检：素材已绑定到手机 screen 槽位');

  const srcAspect = requireModel('device-phone-pro').slots.find((s) => s.id === 'screen').aspect;
  const duoDef = requireModel('device-phone-duo');
  assert.equal(duoDef.category, 'device');
  assert.ok(duoDef.slots.length >= 2, '前置自检：device-phone-duo 应有多个屏幕槽位');
  const expectedSlot = expectedTargetSlotId('device-phone-duo', 'screen', srcAspect, asset.kind);
  assert.equal(expectedSlot, 'outerScreen', '前置自检：与手机 screen 宽高比一致的外屏 outerScreen 应为最近槽位');

  getState().switchPrimaryMockup('device-phone-duo');

  const obj = getState().objects[0];
  assert.equal(getState().objects.length, 1, '切换到折叠屏不应增加对象数');
  assert.equal(obj.id, phoneId, '切换到折叠屏应保留原 object.id');
  assert.equal(obj.modelId, 'device-phone-duo');
  assert.ok(
    Object.values(obj.media).some((p) => p?.assetId === asset.id),
    '切换到折叠屏后素材不得丢失',
  );
  assertAssetBoundOnce(obj, asset.id, expectedSlot, '手机 → device-phone-duo');
});

test('贴图迁移：手机 screen 绑定素材后切换到翻盖折叠屏 device-phone-flip，素材不丢失并落到主大屏 mainScreen', () => {
  requireSwitchApi();
  resetSceneForTest();

  const asset = makeImageAsset({ name: 'flip-artwork.png', width: 1080, height: 2520 });
  getState().addAssets([asset]);

  const phoneId = getState().addObject('device-phone-pro');
  getState().assignMedia(phoneId, 'screen', asset.id);

  const srcAspect = requireModel('device-phone-pro').slots.find((s) => s.id === 'screen').aspect;
  const expectedSlot = expectedTargetSlotId('device-phone-flip', 'screen', srcAspect, asset.kind);
  assert.equal(expectedSlot, 'mainScreen', '前置自检：aspect 9/21 的 mainScreen 比 coverScreen 更接近手机 screen');

  getState().switchPrimaryMockup('device-phone-flip');

  const obj = getState().objects[0];
  assert.equal(getState().objects.length, 1);
  assert.equal(obj.modelId, 'device-phone-flip');
  assertAssetBoundOnce(obj, asset.id, expectedSlot, '手机 → device-phone-flip');
});

test('贴图迁移：同名槽位 ID 优先（手机 screen → 笔记本 screen，即使宽高比发生变化）', () => {
  requireSwitchApi();
  resetSceneForTest();

  const asset = makeImageAsset({ name: 'same-slot.png', width: 900, height: 1950 });
  getState().addAssets([asset]);

  const phoneId = getState().addObject('device-phone-pro');
  getState().assignMedia(phoneId, 'screen', asset.id);
  getState().updatePlacement(phoneId, 'screen', { fit: 'contain', zoom: 1.2 });

  getState().switchPrimaryMockup('device-laptop-pro');

  const obj = getState().objects[0];
  assert.equal(getState().objects.length, 1);
  assert.equal(obj.modelId, 'device-laptop-pro');
  assertPlacementAssetId(obj, 'screen', asset.id, '手机 screen → 笔记本 screen');
});

test('贴图迁移：槽位 ID 不同时按宽高比最接近者迁移（laptop screen → floating-screens 的 card1，而非名称相近的 mainScreen）', () => {
  requireSwitchApi();
  resetSceneForTest();

  const asset = makeImageAsset({ name: 'landscape-16-10.png', width: 1600, height: 1000 });
  getState().addAssets([asset]);

  const laptopId = getState().addObject('device-laptop-pro');
  getState().assignMedia(laptopId, 'screen', asset.id);

  const srcSlot = requireModel('device-laptop-pro').slots.find((s) => s.id === 'screen');
  const targetDef = requireModel('device-floating-screens');
  assert.ok(
    targetDef.slots.every((s) => s.id !== 'screen'),
    '前置自检：目标模型不应包含同名 screen 槽位，确保触发「按 aspect 最接近者」分支',
  );

  const expectedSlot = expectedTargetSlotId('device-floating-screens', 'screen', srcSlot.aspect, asset.kind);
  assert.equal(
    expectedSlot,
    'card1',
    '前置自检：card1（aspect≈1.70）比 mainScreen（aspect≈0.46）更接近 16:10，避免按名称臆测选错槽位',
  );

  getState().switchPrimaryMockup('device-floating-screens');

  const obj = getState().objects[0];
  assert.equal(getState().objects.length, 1);
  assert.equal(obj.modelId, 'device-floating-screens');
  assertAssetBoundOnce(obj, asset.id, expectedSlot, '笔记本 screen → device-floating-screens');
});

test('贴图迁移：跨品类槽位 ID 不同仍按宽高比最接近者迁移（手表 face → 精装画册 cover）', () => {
  requireSwitchApi();
  resetSceneForTest();

  const asset = makeImageAsset({ name: 'watch-artwork.png', width: 396, height: 484 });
  getState().addAssets([asset]);

  const watchId = getState().addObject('device-watch-ultra');
  getState().assignMedia(watchId, 'face', asset.id);

  const srcSlot = requireModel('device-watch-ultra').slots.find((s) => s.id === 'face');
  const expectedSlot = expectedTargetSlotId('print-book-hardcover', 'face', srcSlot.aspect, asset.kind);
  assert.equal(expectedSlot, 'cover', '前置自检：封面 cover 的宽高比与手表表盘最接近');

  getState().switchPrimaryMockup('print-book-hardcover');

  const obj = getState().objects[0];
  assert.equal(getState().objects.length, 1);
  assert.equal(obj.modelId, 'print-book-hardcover');
  assertAssetBoundOnce(obj, asset.id, expectedSlot, '手表 face → 精装画册');
});

// ───────────────────────── 5. 保留用户改名、变换与可见性 ─────────────────────────

test('保留用户改名与变换：switchPrimaryMockup 切换后自定义 name 与 transform 保留', () => {
  requireSwitchApi();
  resetSceneForTest();

  const customName = '客户定制主视觉 · 春季 Campaign';
  const customTransform = {
    position: [13.5, 4.25, -21],
    rotation: [12, 47, -9],
    scale: [1.35, 1.35, 1.35],
  };

  const id = getState().addObject('device-phone-pro', {
    name: customName,
    transform: structuredClone(customTransform),
  });
  getState().updateObjectTransform(id, { position: customTransform.position });

  const targets = ['print-billboard-street', 'device-watch-ultra', 'print-poster-hand'];
  for (const modelId of targets) {
    getState().switchPrimaryMockup(modelId);
    const obj = getState().objects[0];
    assert.equal(getState().objects.length, 1);
    assert.equal(obj.id, id, '连续切换时 object.id 始终保留');
    assert.equal(obj.name, customName, `连续切换到 ${modelId} 后用户自定义 name 必须保留`);
    assert.deepEqual(
      obj.transform,
      customTransform,
      `连续切换到 ${modelId} 后用户自定义 transform（位置/旋转/缩放）必须原样保留，不得被默认变换覆盖`,
    );
  }
});

test('保留变换、可见性与自定义名称：switchObjectModel 原地替换同样保留这些字段', () => {
  requireSwitchApi();
  resetSceneForTest();

  const customName = '隐藏备用的副视觉机位';
  const customTransform = {
    position: [-28, 15, 9.5],
    rotation: [-18, 72, 21],
    scale: [0.85, 1.1, 1.4],
  };
  const asset = makeImageAsset({ name: 'poster-to-be.png' });
  getState().addAssets([asset]);

  const id = getState().addObject('device-phone-pro', {
    name: customName,
    transform: structuredClone(customTransform),
  });
  getState().assignMedia(id, 'screen', asset.id);
  // 通过公开 setState 设置 visible:false（store 提供 toggleObjectVisible 亦可翻转）
  getState().toggleObjectVisible(id);
  assert.equal(getState().objects[0].visible, false, '前置自检：对象已被设为不可见');

  getState().switchObjectModel(id, 'print-poster-hand');

  const obj = getState().objects[0];
  assert.equal(obj.id, id);
  assert.equal(obj.modelId, 'print-poster-hand');
  assert.equal(obj.name, customName, 'switchObjectModel 后自定义名称必须保留');
  assert.deepEqual(obj.transform, customTransform, 'switchObjectModel 后变换必须保留');
  assert.equal(obj.visible, false, 'switchObjectModel 后对象可见性（visible）必须保留');
  assertPlacementAssetId(obj, 'poster', asset.id, 'switchObjectModel 贴图迁移到 poster 槽位');
});

// ───────────────────────── 6. set-* 展台规则 ─────────────────────────

test('set-* 展台规则：带图手机不被替换而是追加展台；再次切其它 set-* 替换已有展台而非继续追加', () => {
  requireSwitchApi();
  resetSceneForTest();

  const setA = 'set-clay-arch';
  const setB = 'set-stone-podium';
  const setC = 'set-dune-stage';
  for (const id of [setA, setB, setC]) {
    const def = requireModel(id);
    assert.ok(id.startsWith('set-'), `前置自检：${id} 必须是 set-* 模型`);
    assert.equal(def.slots.length, 0, `前置自检：${id} 必须是 0 槽位展台`);
  }

  const asset = makeImageAsset({ name: 'hero-phone-screen.png' });
  getState().addAssets([asset]);
  const phoneId = getState().addObject('device-phone-pro');
  getState().assignMedia(phoneId, 'screen', asset.id);
  assert.equal(getState().selectedObjectId, phoneId, '前置自检：当前选中带图手机');

  // 第一次切 set-*：追加展台，不替换手机
  getState().switchPrimaryMockup(setA);
  let st = getState();
  assert.equal(st.objects.length, 2, `只有带图手机时调用 switchPrimaryMockup('${setA}') 必须追加展台（长度变 2），而非替换手机`);
  assert.equal(st.objects[0].id, phoneId, '追加展台后原手机仍在数组中（不被移除/替换）');
  assert.equal(st.objects[0].modelId, 'device-phone-pro', '带图手机的 modelId 不得被 set-* 替换');
  assertPlacementAssetId(st.objects[0], 'screen', asset.id, '切 set-* 后带图手机贴图');
  let setObjs = st.objects.filter((o) => o.modelId.startsWith('set-'));
  assert.equal(setObjs.length, 1, '场景中应恰好有 1 个 set-* 展台对象');
  assert.equal(setObjs[0].modelId, setA, '追加的展台应为首次点击的 set-* 模型');

  // 第二次切另一个 set-*：替换已有展台，不继续追加
  getState().switchPrimaryMockup(setB);
  st = getState();
  assert.equal(st.objects.length, 2, '再次切换另一个 set-* 必须替换已有展台，objects.length 仍为 2（不得继续追加）');
  assert.equal(st.objects[0].id, phoneId, '切换第二个 set-* 后原带图手机仍未被替换');
  assert.equal(st.objects[0].modelId, 'device-phone-pro');
  assertPlacementAssetId(st.objects[0], 'screen', asset.id, '切第二个 set-* 后带图手机贴图');
  setObjs = st.objects.filter((o) => o.modelId.startsWith('set-'));
  assert.equal(setObjs.length, 1, '替换后场景中仍只有 1 个 set-* 展台对象');
  assert.equal(setObjs[0].modelId, setB, '唯一 set-* 对象应更新为新的展台模型');

  // 即使当前选中项是带图手机，切 set-* 也只替换已有展台、绝不替换带图主产品
  st.selectObject(phoneId);
  assert.equal(getState().selectedObjectId, phoneId, '前置自检：显式把选中项切回带图手机');
  getState().switchPrimaryMockup(setC);
  st = getState();
  assert.equal(st.objects.length, 2, '选中手机时切第三个 set-* 也不得继续追加（长度仍为 2）');
  assert.equal(st.objects[0].id, phoneId, '选中手机时切 set-* 绝不替换手机对象');
  assert.equal(st.objects[0].modelId, 'device-phone-pro');
  assertPlacementAssetId(st.objects[0], 'screen', asset.id, '选中手机切第三个 set-* 后手机贴图');
  setObjs = st.objects.filter((o) => o.modelId.startsWith('set-'));
  assert.equal(setObjs.length, 1, '场景中仍只有 1 个 set-* 展台对象');
  assert.equal(setObjs[0].modelId, setC, '已有 set-* 展台应被替换为最新选择的展台');
});

test('switchPrimaryMockup 目标优先级：选中非 set → 首个非 set → 仅场景无 (非 set) 主产品时 addObject', () => {
  requireSwitchApi();
  const isSetObj = (o) =>
    o.modelId.startsWith('set-') || registryMod.getModel(o.modelId)?.category === 'set';

  // ① 空场景（无选中对象）：仍走 addObject 新增主产品
  resetSceneForTest();
  assert.equal(getState().selectedObjectId, null);
  getState().switchPrimaryMockup('device-phone-pro');
  let st = getState();
  assert.equal(st.objects.length, 1, '空场景时 switchPrimaryMockup 应通过 addObject 新增 1 个对象');
  assert.equal(st.objects[0].modelId, 'device-phone-pro');
  assert.equal(st.selectedObjectId, st.objects[0].id, '空场景新建主产品后应选中该对象');

  // ② 非空且已有非 set 主产品、selectedObjectId === null：切换场景中第一个非 set 对象，不得 addObject
  resetSceneForTest();
  const firstNonSetId = getState().addObject('device-phone-pro');
  const secondNonSetId = getState().addObject('device-laptop-pro');
  getState().selectObject(null);
  assert.equal(getState().selectedObjectId, null, '前置自检：已清空选中项，但场景中已有主产品');

  getState().switchPrimaryMockup('device-watch-ultra');
  st = getState();
  assert.equal(
    st.objects.length,
    2,
    '非空场景已有非 set 主产品时，即使 selectedObjectId 为 null 也不得退化为 addObject（对象数不得 +1）',
  );
  assert.deepEqual(st.objects.map((o) => o.id), [firstNonSetId, secondNonSetId], '原地切换不得改变数组 id 顺序');
  assert.equal(st.objects[0].modelId, 'device-watch-ultra', '无选中主产品时优先替换场景中第一个非 set 对象');
  assert.equal(st.objects[1].modelId, 'device-laptop-pro', '未命中的第二个非 set 对象不应被改动');

  // ③ 数组首位是 set 展台、当前选中的也是 set 展台：仍定位到「第一个非 set 对象」原地切换
  resetSceneForTest();
  const firstSetId = getState().addObject('set-clay-arch');
  const primaryAId = getState().addObject('device-phone-pro');
  const primaryBId = getState().addObject('print-poster-hand');
  getState().selectObject(firstSetId);
  assert.equal(getState().selectedObjectId, firstSetId, '前置自检：当前选中项是 set 展台');

  getState().switchPrimaryMockup('device-watch-ultra');
  st = getState();
  assert.equal(st.objects.length, 3, '选中 set 展台且场景已有非 set 主产品时不得追加新对象');
  assert.deepEqual(st.objects.map((o) => o.id), [firstSetId, primaryAId, primaryBId]);
  assert.equal(st.objects[0].modelId, 'set-clay-arch', 'objects[0] 是 set 展台，不应被非 set 主样机替换');
  assert.ok(isSetObj(st.objects[0]), '原 set 展台必须保留 set 身份');
  assert.equal(st.objects[1].id, primaryAId);
  assert.equal(st.objects[1].modelId, 'device-watch-ultra', '应跳过 set 命中第一个非 set 对象（而非盲目取 objects[0]）');
  assert.equal(st.objects[2].modelId, 'print-poster-hand', '其它非 set 对象不应被误改');

  // ④ 显式选中的非 set 对象不是数组第一个非 set 对象：优先切换选中的非 set 对象
  getState().selectObject(primaryBId);
  getState().switchPrimaryMockup('print-poster-wall');
  st = getState();
  assert.equal(st.objects.length, 3, '切换选中非 set 对象时对象数不变');
  assert.deepEqual(st.objects.map((o) => o.id), [firstSetId, primaryAId, primaryBId]);
  assert.equal(st.objects[1].modelId, 'device-watch-ultra', '未选中的首个非 set 对象保持上一步模型不变');
  assert.equal(st.objects[2].modelId, 'print-poster-wall', '优先原地替换当前选中的非 set 对象');

  // ⑤ 场景只有 set 展台、没有任何非 set 主产品：无论选中 set 还是 null，都通过 addObject 新增主产品
  resetSceneForTest();
  const onlySetId = getState().addObject('set-stone-podium');
  getState().selectObject(onlySetId);
  getState().switchPrimaryMockup('device-phone-pro');
  st = getState();
  assert.equal(st.objects.length, 2, '场景只有 set 展台（选中的也是 set）且无任何主产品时，应 addObject 新增主产品');
  assert.ok(st.objects.some((o) => o.id === onlySetId && o.modelId === 'set-stone-podium'), '原展台仍保留');
  assert.equal(st.objects.filter((o) => !isSetObj(o)).length, 1, '新增后场景恰好有 1 个非 set 主产品');
  assert.equal(st.objects.filter((o) => !isSetObj(o))[0].modelId, 'device-phone-pro');

  resetSceneForTest();
  const onlySetId2 = getState().addObject('set-clay-arch');
  getState().selectObject(null);
  getState().switchPrimaryMockup('print-poster-wall');
  st = getState();
  assert.equal(st.objects.length, 2, '场景只有 set 展台且无选中项时同样应 addObject 新增主产品');
  assert.ok(st.objects.some((o) => o.id === onlySetId2 && o.modelId === 'set-clay-arch'));
  assert.equal(st.objects.filter((o) => !isSetObj(o)).length, 1);
  assert.equal(st.objects.find((o) => !isSetObj(o)).modelId, 'print-poster-wall');
});

// ───────────────────────── 7. 显式添加仍可增加 ─────────────────────────

test('显式添加仍可增加：调用 addObject 后 objects.length 严格 +1', () => {
  requireSwitchApi();
  resetSceneForTest();

  const firstId = getState().addObject('device-phone-pro');
  assert.equal(getState().objects.length, 1, '前置自检：初始 1 个对象');

  const before1 = getState().objects.length;
  const addedId1 = getState().addObject('device-watch-ultra');
  let st = getState();
  assert.equal(st.objects.length, before1 + 1, '显式调用 addObject 后 objects.length 必须 +1');
  assert.equal(st.objects[0].id, firstId, '显式 addObject 不移除原对象');
  assert.equal(st.objects[1].id, addedId1, 'addObject 返回值应为新追加对象的 id');
  assert.equal(st.objects[1].modelId, 'device-watch-ultra');
  assert.notEqual(addedId1, firstId, '新对象必须拥有独立的新 id');

  const before2 = st.objects.length;
  getState().addObject('print-poster-hand');
  assert.equal(getState().objects.length, before2 + 1, '连续第二次显式 addObject 仍使 objects.length +1');

  const before3 = getState().objects.length;
  getState().addObject('set-clay-arch');
  assert.equal(getState().objects.length, before3 + 1, '显式 addObject 添加 set-* 展台同样直接增加对象数（不受点击切换规则限制）');
});

// ───────────────────────── 8. 自动取景 ─────────────────────────

test('自动取景：手表（focusDistance 20）切到广告牌（focusDistance 420）及切回后，相机 position 与 position↔target 距离相应更新', () => {
  requireSwitchApi();
  resetSceneForTest();

  const watchDef = requireModel('device-watch-ultra');
  const billboardDef = requireModel('print-billboard-street');
  assert.ok(
    billboardDef.focusDistance >= watchDef.focusDistance * 10,
    `前置自检：两模型 focusDistance 差异须足够大（watch=${watchDef.focusDistance}，billboard=${billboardDef.focusDistance}）`,
  );

  const watchId = getState().addObject('device-watch-ultra');
  // 模拟用户正近距离看手表：相机距 target 约 20cm
  getState().patchCamera({
    position: [0, 14, 20],
    target: [0, 12, 0],
    focusDistance: watchDef.focusDistance,
  });

  const beforeWatchSwitch = structuredClone(getState().camera);
  const distBefore = viewDistance(beforeWatchSwitch);
  assert.ok(distBefore < 30, `前置自检：初始观察距离应接近手表尺度，实际 ${distBefore.toFixed(2)}`);

  // 手表 → 广告牌：取景距离必须显著拉大到广告牌尺度，不再停留在 ~20cm
  getState().switchPrimaryMockup('print-billboard-street');
  const camOnBillboard = structuredClone(getState().camera);
  assertFiniteVec3(camOnBillboard.position, '切到广告牌后的 camera.position');
  assertFiniteVec3(camOnBillboard.target, '切到广告牌后的 camera.target');
  assert.notDeepEqual(
    camOnBillboard.position,
    beforeWatchSwitch.position,
    '从手表切到广告牌后 camera.position 必须更新（不能仍停在旧相机位置）',
  );

  const distOnBillboard = viewDistance(camOnBillboard);
  assert.ok(
    distOnBillboard > distBefore * 4,
    `切到广告牌后 position↔target 取景距离必须大幅拉远（旧 ${distBefore.toFixed(2)} → 新 ${distOnBillboard.toFixed(2)}），不得停留在旧距离`,
  );
  assert.ok(
    Math.abs(distOnBillboard - billboardDef.focusDistance) <
      Math.abs(distOnBillboard - watchDef.focusDistance),
    `切到广告牌后相机取景距离（${distOnBillboard.toFixed(2)}）应更接近广告牌 focusDistance（${billboardDef.focusDistance}）而非手表（${watchDef.focusDistance}）`,
  );
  assert.ok(
    distOnBillboard > billboardDef.focusDistance * 0.25 &&
      distOnBillboard < billboardDef.focusDistance * 4,
    `切到广告牌后相机取景距离（${distOnBillboard.toFixed(2)}）应处于广告牌 focusDistance（${billboardDef.focusDistance}）的合理取景量级内`,
  );

  // 广告牌 → 手表：取景距离必须显著拉近回手表尺度
  getState().switchPrimaryMockup('device-watch-ultra');
  const camBackOnWatch = structuredClone(getState().camera);
  assertFiniteVec3(camBackOnWatch.position, '切回手表后的 camera.position');
  assertFiniteVec3(camBackOnWatch.target, '切回手表后的 camera.target');
  assert.notDeepEqual(
    camBackOnWatch.position,
    camOnBillboard.position,
    '从广告牌切回手表后 camera.position 必须再次更新（不能停留在广告牌远机位）',
  );

  const distBackOnWatch = viewDistance(camBackOnWatch);
  assert.ok(
    distBackOnWatch < distOnBillboard * 0.4,
    `从广告牌切回手表后 position↔target 距离必须大幅拉近（广告牌时 ${distOnBillboard.toFixed(2)} → 切回后 ${distBackOnWatch.toFixed(2)}）`,
  );
  assert.ok(
    Math.abs(distBackOnWatch - watchDef.focusDistance) <
      Math.abs(distBackOnWatch - billboardDef.focusDistance),
    `切回手表后相机取景距离（${distBackOnWatch.toFixed(2)}）应更接近手表 focusDistance（${watchDef.focusDistance}）而非广告牌（${billboardDef.focusDistance}）`,
  );

  assert.equal(getState().objects.length, 1, '往返切换全程场景对象数保持为 1');
  assert.equal(getState().objects[0].id, watchId, '往返切换全程对象 id 保持不变');
});
