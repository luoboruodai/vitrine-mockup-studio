/**
 * 模型注册表与官方预设完整性（含 .tsx 组件，借 Vite SSR 加载器解析 JSX 与别名）
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

let server;
let registry;
let presets;

test.before(async () => {
  server = await createServer({
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'error',
  });
  registry = await server.ssrLoadModule('/src/three/registry.ts');
  presets = await server.ssrLoadModule('/src/presets/index.ts');
});

test.after(async () => {
  await server?.close();
});

test('五个品类均有模型，总数 ≥ 30，且 id 全局唯一', () => {
  const all = registry.ALL_MODELS;
  assert.ok(all.length >= 30, `模型总数仅 ${all.length}`);
  const ids = new Set(all.map((m) => m.id));
  assert.equal(ids.size, all.length, '存在重复 modelId');
  for (const cat of ['device', 'print', 'packaging', 'apparel', 'set']) {
    assert.ok(registry.listModels(cat).length > 0, `品类 ${cat} 为空`);
  }
});

test('每个模型定义字段完整：名称、组件、参数默认值类型、槽位', () => {
  for (const m of registry.ALL_MODELS) {
    assert.ok(m.id && typeof m.id === 'string', '缺 id');
    assert.ok(m.nameZh && typeof m.nameZh === 'string', `${m.id} 缺 nameZh`);
    assert.ok(m.blurb && typeof m.blurb === 'string', `${m.id} 缺 blurb`);
    assert.ok(m.focusDistance > 0, `${m.id} focusDistance 非正数`);
    assert.equal(typeof m.Component, 'function', `${m.id} 缺 Component`);
    assert.ok(Array.isArray(m.params), `${m.id} params 非数组`);
    assert.ok(Array.isArray(m.slots), `${m.id} slots 非数组`);
    for (const p of m.params) {
      assert.ok(p.key && p.label, `${m.id} 参数缺 key/label`);
      assert.notEqual(p.default, undefined, `${m.id}.${p.key} 缺默认值`);
    }
    const slotIds = m.slots.map((s) => s.id);
    assert.equal(new Set(slotIds).size, slotIds.length, `${m.id} 槽位 id 重复`);
    const paramKeys = m.params.map((p) => p.key);
    assert.equal(new Set(paramKeys).size, paramKeys.length, `${m.id} 参数 key 重复`);
  }
});

test('默认初始样机 device-phone-pro 存在且有可贴图槽位', () => {
  const def = registry.getModel('device-phone-pro');
  assert.ok(def, '缺少默认样机 device-phone-pro');
  assert.ok(def.slots.length > 0, '默认样机没有媒体槽位');
});

test('defaultParamsFor / resolveParams 行为正确', () => {
  const def = registry.getModel('device-phone-pro');
  const bag = registry.defaultParamsFor(def);
  assert.equal(Object.keys(bag).length, def.params.length);
  const firstKey = def.params[0].key;
  const merged = registry.resolveParams(def, { [firstKey]: 'override' });
  assert.equal(merged[firstKey], 'override');
});

test('官方预设非空，且引用的 modelId 全部存在于注册表', () => {
  const list = presets.OFFICIAL_PRESETS;
  assert.ok(Array.isArray(list) && list.length >= 6, `预设仅 ${list?.length} 套`);
  const ids = new Set(list.map((p) => p.id));
  assert.equal(ids.size, list.length, '预设 id 重复');
  for (const p of list) {
    assert.ok(p.name && p.nameZh, `${p.id} 缺名称`);
    assert.ok(['static', 'animated'].includes(p.category), `${p.id} category 非法`);
    assert.ok(Array.isArray(p.snapshot.objects), `${p.id} 缺 objects`);
    for (const o of p.snapshot.objects) {
      assert.ok(registry.getModel(o.modelId), `${p.id} 引用了不存在的模型 ${o.modelId}`);
    }
    if (p.category === 'animated') {
      assert.ok(p.timeline, `${p.id} 为动态预设但缺 timeline`);
    }
  }
});
