/**
 * 跨席位契约对账（Vitrine 口径）：
 *  1. TSX 中使用的 `.af-*` 类名必须在 src/styles/*.css 中有定义（内部 `af-` 前缀按契约保留）
 *  2. IPC 通道（`vitrine:*`）在 electron/types.ts、preload.ts、main.ts 三处一致，preload 只暴露 `window.vitrine`
 *  3. preload 暴露的方法在 src/types/scene.ts 的 VitrineBridge 中均有声明
 *  4. 工程扩展名为 `.vitrine.json`（读取兼容 `.artfan.json`），核心链路走 `window.vitrine` 与 `[vitrine-cli]` 日志前缀
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function walk(dir, exts, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, exts, out);
    else if (exts.some((e) => entry.name.endsWith(e))) out.push(full);
  }
  return out;
}

/** 仅提取静态字符串字面量里的 af-* 类名（跳过动态拼接的 `af-x-${y}`） */
function collectUsedClasses() {
  const used = new Map();
  const files = walk(path.join(ROOT, 'src'), ['.ts', '.tsx']);
  const literalRe = /(['"`])([^'"`\n]*)\1/g;
  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(literalRe)) {
      const text = m[2];
      if (text.includes('${')) continue;
      for (const token of text.split(/\s+/)) {
        if (/^af-[a-z0-9]+(?:-[a-z0-9]+)*(?:__(?:[a-z0-9]+-?)+)?(?:--[a-z0-9-]+)?$/.test(token)) {
          if (!used.has(token)) used.set(token, path.relative(ROOT, file));
        }
      }
    }
  }
  return used;
}

function collectDefinedClasses() {
  const defined = new Set();
  for (const file of walk(path.join(ROOT, 'src'), ['.css'])) {
    const css = fs.readFileSync(file, 'utf8');
    for (const m of css.matchAll(/\.(af-[a-z0-9]+(?:[-_]+[a-z0-9]+)*)/g)) {
      defined.add(m[1]);
    }
  }
  return defined;
}

test('TSX 引用的静态 .af-* 类名在样式表中均有定义', () => {
  const used = collectUsedClasses();
  const defined = collectDefinedClasses();
  assert.ok(used.size > 50, `仅采集到 ${used.size} 个类名，采集逻辑可能失效`);
  const missing = [...used.entries()]
    .filter(([cls]) => !defined.has(cls))
    .map(([cls, file]) => `${cls} (${file})`)
    .sort();
  assert.deepEqual(missing, [], `以下类名缺少 CSS 定义：\n${missing.join('\n')}`);
});

test('IPC 通道在 types / preload / main 三处一致（vitrine:*）', () => {
  const types = fs.readFileSync(path.join(ROOT, 'electron/types.ts'), 'utf8');
  const preload = fs.readFileSync(path.join(ROOT, 'electron/preload.ts'), 'utf8');
  const main = fs.readFileSync(path.join(ROOT, 'electron/main.ts'), 'utf8');

  const ipcBlock = /export const IPC_CHANNELS\s*=\s*\{([\s\S]*?)\}\s*as const/.exec(types);
  assert.ok(ipcBlock, '未找到 IPC_CHANNELS 常量定义');

  const entries = [...ipcBlock[1].matchAll(/^\s{2}(\w+):\s*'([^']+)'/gm)].map((m) => [m[1], m[2]]);
  const keys = entries.map(([k]) => k);
  const channels = entries.map(([, ch]) => ch);

  const expectedChannels = [
    'vitrine:save-file',
    'vitrine:open-media',
    'vitrine:read-data-url',
    'vitrine:save-project',
    'vitrine:open-project',
    'vitrine:reveal',
    'vitrine:app-info',
    'vitrine:save-file-silent',
    'vitrine:menu',
  ];

  assert.ok(channels.length >= 9, `仅解析到 ${channels.length} 个通道`);
  assert.equal(new Set(keys).size, keys.length, 'IPC_CHANNELS 键名重复');
  assert.equal(new Set(channels).size, channels.length, '通道名重复');
  assert.deepEqual(
    [...channels].sort(),
    [...expectedChannels].sort(),
    'IPC 通道集合必须为 vitrine:* 契约指定的 9 条通道，不得残留 artfan:* 或改名',
  );

  for (const key of keys) {
    if (key === 'menu') continue; // menu 为主→渲染单向推送
    assert.ok(preload.includes(`IPC_CHANNELS.${key}`), `preload 未使用 IPC_CHANNELS.${key}`);
    assert.ok(main.includes(`IPC_CHANNELS.${key}`), `main 未注册 IPC_CHANNELS.${key}`);
  }

  assert.match(preload, /contextBridge\.exposeInMainWorld\(\s*['"]vitrine['"]/, 'preload 必须暴露 window.vitrine');
  assert.doesNotMatch(preload, /contextBridge\.exposeInMainWorld\(\s*['"]artfan['"]/, 'preload 不得再暴露 window.artfan');
});

test('preload 暴露的桥接方法在渲染层 VitrineBridge 中均有声明', () => {
  const preload = fs.readFileSync(path.join(ROOT, 'electron/preload.ts'), 'utf8');
  const electronTypes = fs.readFileSync(path.join(ROOT, 'electron/types.ts'), 'utf8');
  const sceneTypes = fs.readFileSync(path.join(ROOT, 'src/types/scene.ts'), 'utf8');
  const bridgeBlock = /export interface VitrineBridge\s*\{([\s\S]*?)\n\}/.exec(sceneTypes);
  assert.ok(bridgeBlock, '未找到 VitrineBridge 定义');
  const declared = bridgeBlock[1];

  const electronBridgeBlock = /export interface VitrineBridge\s*\{([\s\S]*?)\n\}/.exec(electronTypes);
  assert.ok(electronBridgeBlock, 'electron/types.ts 未找到 VitrineBridge 定义');

  const windowBlock = /declare global\s*\{\s*interface Window\s*\{([\s\S]*?)\n\s*\}\s*\}/.exec(sceneTypes);
  assert.ok(windowBlock, '未找到全局 Window 桥类型声明');
  assert.match(windowBlock[1], /\bvitrine\?\s*:\s*VitrineBridge/, 'Window 必须声明 vitrine?: VitrineBridge');
  assert.doesNotMatch(windowBlock[1], /\bartfan\??\s*:/, 'Window 不得再声明 artfan 桥属性');

  const methods = ['saveFile', 'openMediaFiles', 'readFileAsDataUrl', 'saveProject', 'openProject', 'revealInFolder', 'getAppInfo', 'onMenuAction', 'saveFileSilent'];
  for (const name of methods) {
    assert.ok(preload.includes(name), `preload 缺少 ${name}`);
    assert.ok(declared.includes(`${name}(`), `VitrineBridge（src/types/scene.ts）未声明 ${name}`);
    assert.ok(electronBridgeBlock[1].includes(`${name}(`), `VitrineBridge（electron/types.ts）未声明 ${name}`);
  }
});

test('工程扩展名与核心链路遵循 .vitrine.json / window.vitrine 契约并兼容旧工程', () => {
  const projectIO = fs.readFileSync(path.join(ROOT, 'src/store/projectIO.ts'), 'utf8');
  const electronTypes = fs.readFileSync(path.join(ROOT, 'electron/types.ts'), 'utf8');
  const main = fs.readFileSync(path.join(ROOT, 'electron/main.ts'), 'utf8');
  const cliRunner = fs.readFileSync(path.join(ROOT, 'src/cli-runner/runCliJob.ts'), 'utf8');
  const download = fs.readFileSync(path.join(ROOT, 'src/export/download.ts'), 'utf8');

  assert.ok(projectIO.includes('.vitrine.json'), 'projectIO.ts 默认工程扩展名必须为 .vitrine.json');
  assert.match(electronTypes, /PROJECT_EXT\s*=\s*['"]\.vitrine\.json['"]/, 'electron PROJECT_EXT 必须为 .vitrine.json');
  assert.match(electronTypes, /LEGACY_PROJECT_EXT\s*=\s*['"]\.artfan\.json['"]/, 'LEGACY_PROJECT_EXT 必须为 .artfan.json');
  assert.ok(main.includes('PROJECT_EXT'), 'electron/main.ts 必须使用 PROJECT_EXT 常量处理默认工程扩展名');
  assert.match(main, /['"]vitrine\.json['"]/, 'main.ts 打开/保存对话框过滤器必须包含 vitrine.json');
  assert.match(main, /['"]artfan\.json['"]/, 'main.ts 打开/保存对话框过滤器必须保留 artfan.json 以兼容旧工程');

  const combined = [projectIO, electronTypes, main, cliRunner].join('\n');
  assert.match(combined, /artfan\\?\.json/, '读取链路必须兼容旧 .artfan.json 工程');

  for (const [label, src] of [['projectIO.ts', projectIO], ['download.ts', download], ['runCliJob.ts', cliRunner]]) {
    assert.ok(src.includes('window.vitrine'), `${label} 必须通过 window.vitrine 访问 Electron 桥`);
    assert.ok(!src.includes('window.artfan'), `${label} 不得残留 window.artfan`);
  }
  assert.ok(cliRunner.includes('[vitrine-cli]'), 'runCliJob.ts 日志前缀必须为 [vitrine-cli]');
});

test('src 与 electron 目录无 tsc 误产出的游离 .js 文件', () => {
  const stray = [
    ...walk(path.join(ROOT, 'src'), ['.js']),
    ...walk(path.join(ROOT, 'electron'), ['.js']),
  ].map((f) => path.relative(ROOT, f));
  assert.deepEqual(stray, []);
});
