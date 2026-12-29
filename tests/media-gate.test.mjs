/**
 * Vitrine 1.0.1 媒体失败归类与导出前媒体门禁测试（对应 .crew-vitrine-media1.md 六席契约，S6 席位）
 *
 * 覆盖范围：
 *  1. classifyMediaError 原因码归类（permission-denied / decode-error / timeout / unknown），
 *     只按生产真实签名 classifyMediaError({ url, mediaErrorCode, isTimeout }) 断言，且 decode/timeout 优先于 file:；
 *  1b. collectVisibleAssetIds 可见性过滤行为（排除 visible:false 对象绑定的素材、全隐藏返回 []）；
 *  2. waitForMediaSettled 四种核心语义（空数组 / 无失败已就绪 / 含失败记录 / loading 超时返回 timeout 项），
 *     并补充失败登记去重、assetIds 范围过滤、subscribeMediaLoadState 订阅退订与视频 MediaError 归类；
 *  3. 源码契约断言：src/three/media/index.ts 导出三个门禁 API、src/cli-runner/runCliJob.ts 使用
 *     collectVisibleAssetIds 且 `await waitForMediaSettled(...)`，日志前缀仍为 [vitrine-cli]；
 *  4. seekVideosForExport 逐帧 seek 回归（R2-P1-01）：跳过隐藏对象视频、可见/隐藏共享素材只 seek 一次、
 *     seek 期间驱逐安全退出不重试、首次超时二次成功、连续两次超时 reject 含素材名与「超时」、
 *     各结束路径临时 seeked/error 监听器与定时器全部清理。
 *
 * 加载方式说明：
 *  - three 在裸 Node 下可直接 import（先例：tests/placement.test.mjs）；
 *  - 直接用 tests/alias-hooks.mjs + Node TS 剥离导入 textureCache.ts 会在传递依赖
 *    textureCache → sceneStore → three/registry → devices/*.tsx 处报 ERR_UNKNOWN_FILE_EXTENSION(".tsx")；
 *  - 因此采用仓库既有先例 tests/registry.test.mjs 的 Vite ssrLoadModule（middlewareMode，不监听端口、
 *    不启动 Electron），在纯 Node 进程内加载真实 textureCache.ts / index.ts，配合轻量 mock DOM
 *    （Image / document / HTMLVideoElement 桩）驱动真实加载与失败回调。
 *  - 全程不读取真实用户素材：`file:///Users/x/Downloads/...` 仅作为字符串赋给 mock Image.src，
 *    https 地址统一使用永不解析的 `.invalid` 保留域，mock 桩不发起任何网络或磁盘请求。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readSource = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

let viteServer;
let textureCacheMod;
let mediaBarrelMod;
let sceneStoreMod;
let savedSceneState = null;

function restoreSceneState() {
  if (savedSceneState && sceneStoreMod?.useSceneStore) {
    sceneStoreMod.useSceneStore.setState({
      objects: savedSceneState.objects,
      assets: savedSceneState.assets,
    });
    savedSceneState = null;
  }
}

test.before(async () => {
  viteServer = await createServer({
    root: ROOT,
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'error',
  });
  textureCacheMod = await viteServer.ssrLoadModule('/src/three/media/textureCache.ts');
  mediaBarrelMod = await viteServer.ssrLoadModule('/src/three/media/index.ts');
  sceneStoreMod = await viteServer.ssrLoadModule('/src/store/sceneStore.ts');
});

test.after(async () => {
  restoreSceneState();
  try {
    textureCacheMod?.disposeMediaCache?.();
  } catch {
    // 清理失败不掩盖测试结果
  }
  restoreDomMocks();
  await viteServer?.close();
});

test.afterEach(() => {
  restoreSceneState();
  try {
    textureCacheMod?.disposeMediaCache?.();
  } catch {
    // 忽略清理阶段异常
  }
  restoreDomMocks();
});

// ───────────────────────── 轻量 DOM 桩（不碰真实文件系统/网络） ─────────────────────────

const DOM_GLOBAL_KEYS = [
  'Image',
  'HTMLImageElement',
  'HTMLVideoElement',
  'MediaError',
  'document',
];
const savedDescriptors = new Map();

function defineGlobal(key, value) {
  if (!savedDescriptors.has(key)) {
    savedDescriptors.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
  }
  Object.defineProperty(globalThis, key, {
    configurable: true,
    enumerable: true,
    writable: true,
    value,
  });
}

function restoreDomMocks() {
  for (const key of DOM_GLOBAL_KEYS) {
    const desc = savedDescriptors.get(key);
    if (desc) {
      Object.defineProperty(globalThis, key, desc);
    } else if (key in globalThis) {
      delete globalThis[key];
    }
  }
  savedDescriptors.clear();
}

function makeImageStubClass(onImageSrc) {
  return class MockImage {
    constructor() {
      this.crossOrigin = undefined;
      this.decoding = 'auto';
      this.onload = null;
      this.onerror = null;
      this.naturalWidth = 0;
      this.naturalHeight = 0;
      this._src = '';
    }

    get src() {
      return this._src;
    }

    set src(value) {
      this._src = String(value ?? '');
      // 空 src 用于中断加载，不触发新的错误回调（与真实浏览器一致）
      if (this._src) onImageSrc?.(this, this._src);
    }

    setAttribute() {}
    removeAttribute() {}
    remove() {}
  };
}

function makeVideoStubClass(onVideoLoad) {
  return class MockHTMLVideoElement {
    constructor() {
      this.muted = false;
      this.defaultMuted = false;
      this.loop = false;
      this.playsInline = false;
      this.preload = 'auto';
      this.crossOrigin = undefined;
      this.style = {};
      this.readyState = 0;
      this.networkState = 0;
      this.paused = true;
      this.error = null;
      this.duration = NaN;
      this.currentTime = 0;
      this.videoWidth = 0;
      this.videoHeight = 0;
      this.currentSrc = '';
      this._src = '';
      this._listeners = new Map();
    }

    get src() {
      return this._src;
    }

    set src(value) {
      this._src = String(value ?? '');
      this.currentSrc = this._src;
    }

    setAttribute() {}

    removeAttribute(name) {
      if (name === 'src') {
        this._src = '';
        this.currentSrc = '';
      }
    }

    pause() {
      this.paused = true;
    }

    play() {
      this.paused = false;
      return Promise.resolve();
    }

    load() {
      if (this._src) onVideoLoad?.(this, this._src);
    }

    remove() {}
    appendChild(el) {
      return el;
    }

    addEventListener(type, fn) {
      if (!this._listeners.has(type)) this._listeners.set(type, new Set());
      this._listeners.get(type).add(fn);
    }

    removeEventListener(type, fn) {
      this._listeners.get(type)?.delete(fn);
    }

    dispatch(type) {
      const event = { type, target: this };
      for (const fn of Array.from(this._listeners.get(type) ?? [])) {
        fn.call(this, event);
      }
      const propHandler = this[`on${type}`];
      if (typeof propHandler === 'function') propHandler.call(this, event);
    }
  };
}

function installDomMocks({ onImageSrc, onVideoLoad } = {}) {
  const ImageClass = makeImageStubClass(onImageSrc);
  const VideoClass = makeVideoStubClass(onVideoLoad);
  defineGlobal('Image', ImageClass);
  defineGlobal('HTMLImageElement', ImageClass);
  defineGlobal('HTMLVideoElement', VideoClass);
  defineGlobal('MediaError', { MEDIA_ERR_SRC_NOT_SUPPORTED: 4 });
  defineGlobal('document', {
    createElement(tag) {
      const t = String(tag).toLowerCase();
      if (t === 'video') return new VideoClass();
      if (t === 'img' || t === 'image') return new ImageClass();
      return { style: {}, setAttribute() {}, removeAttribute() {}, remove() {} };
    },
    body: {
      appendChild(el) {
        return el;
      },
      removeChild(el) {
        return el;
      },
    },
    querySelector() {
      return null;
    },
  });
}

let assetSeq = 0;
function uniqueId(prefix) {
  assetSeq += 1;
  return `s6-${prefix}-${assetSeq}-${Math.random().toString(36).slice(2, 8)}`;
}

function makeAsset(overrides = {}) {
  return {
    id: uniqueId('asset'),
    name: 'mock-asset.png',
    kind: 'image',
    url: 'https://example.invalid/mock-asset.png',
    width: 800,
    height: 600,
    ...overrides,
  };
}

function makePlacement(assetId) {
  return { ...sceneStoreMod.defaultPlacement(assetId), assetId };
}

function makeSceneObject(overrides = {}) {
  return {
    id: uniqueId('obj'),
    modelId: 'device-phone-pro',
    name: '门禁测试样机',
    transform: { position: [0, 10, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    params: {},
    media: {},
    visible: true,
    locked: false,
    ...overrides,
  };
}

function withSceneState({ objects, assets }, run) {
  const useSceneStore = sceneStoreMod.useSceneStore;
  savedSceneState = {
    objects: useSceneStore.getState().objects,
    assets: useSceneStore.getState().assets,
  };
  try {
    useSceneStore.setState({ objects, assets });
    return run(useSceneStore);
  } finally {
    restoreSceneState();
  }
}

// ───────────────────────── 通用断言辅助 ─────────────────────────

function withTimeout(promise, ms, label) {
  let timer = null;
  const guard = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`${label}：超过 ${ms}ms 仍未 resolve（疑似永久悬挂）`));
    }, ms);
  });
  return Promise.race([Promise.resolve(promise), guard]).finally(() => {
    if (timer !== null) clearTimeout(timer);
  });
}

async function waitUntil(predicate, timeoutMs, label) {
  const start = performance.now();
  while (!predicate()) {
    if (performance.now() - start > timeoutMs) {
      throw new Error(`等待超时（${timeoutMs}ms）：${label}`);
    }
    await new Promise((r) => setTimeout(r, 10));
  }
}

/**
 * 只按生产真实签名 classifyMediaError({ url, mediaErrorCode, isTimeout }) 单次调用断言，
 * 不再尝试多种候选签名，避免形参错位时靠其它签名偶然命中造成假通过。
 */
function assertMediaClassified(input, expectedCode, checkMessage, label) {
  const fn = textureCacheMod?.classifyMediaError;
  assert.equal(
    typeof fn,
    'function',
    'textureCache.ts 必须导出 classifyMediaError 函数用于原因码归类',
  );

  const arg = {
    url: typeof input.url === 'string' ? input.url : '',
    mediaErrorCode: input.mediaErrorCode,
    isTimeout: input.isTimeout,
  };
  const value = fn(arg);
  assert.ok(
    value && typeof value === 'object',
    `${label}：classifyMediaError(${JSON.stringify(arg)}) 必须返回 { code, message } 对象`,
  );
  assert.equal(
    value.code,
    expectedCode,
    `${label}：classifyMediaError(${JSON.stringify(arg)}) 返回 code="${value.code}"，期望 "${expectedCode}"`,
  );
  assert.equal(
    typeof value.message === 'string' && checkMessage(value.message),
    true,
    `${label}：返回 message「${value.message}」不符合提示语口径要求`,
  );
  return value;
}

function isNonEmptyChinese(text) {
  return typeof text === 'string' && text.trim().length > 0 && /[一-龥]/.test(text);
}

/** 去除注释（保留字符串与模板字面量原文），避免命中注释里的示例代码 */
function stripComments(src) {
  let out = '';
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1];
    if (c === '/' && n === '/') {
      while (i < src.length && src[i] !== '\n') i += 1;
      continue;
    }
    if (c === '/' && n === '*') {
      i += 2;
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) {
        if (src[i] === '\n') out += '\n';
        i += 1;
      }
      i += 2;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      const quote = c;
      out += c;
      i += 1;
      while (i < src.length) {
        out += src[i];
        if (src[i] === '\\') {
          i += 1;
          if (i < src.length) out += src[i];
        } else if (src[i] === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }
    out += c;
    i += 1;
  }
  return out;
}

// ───────────────────────── 1. classifyMediaError 原因码归类 ─────────────────────────

test('classifyMediaError：纯 file:// 失败归为 permission-denied，但 MediaError=4 / 超时优先于 file:', async () => {
  const fileUrl = 'file:///Users/x/Downloads/04.mp4';

  // 核心契约：纯 file:（无解码失败或超时线索）→ permission-denied + 权限/移动提示
  await assertMediaClassified(
    { url: fileUrl },
    'permission-denied',
    (msg) => msg.includes('权限') || msg.includes('移动'),
    '纯 file: 无其它线索',
  );

  // 生产 recordEntryFailure 对 file:// 图片 onerror 的真实入参（mediaErrorCode: null, isTimeout: false）
  await assertMediaClassified(
    { url: fileUrl, mediaErrorCode: null, isTimeout: false },
    'permission-denied',
    (msg) => msg.includes('权限') || msg.includes('移动'),
    'file: 显式空 mediaErrorCode/isTimeout 仍归 permission-denied',
  );

  // P2-03 新优先级：MediaError code=4 解码失败优先于 file: 泛化权限归类
  await assertMediaClassified(
    { url: fileUrl, mediaErrorCode: 4, isTimeout: false },
    'decode-error',
    isNonEmptyChinese,
    'file: + mediaErrorCode: 4 应为 decode-error',
  );

  // P2-03 新优先级：超时优先于 file: 泛化权限归类
  await assertMediaClassified(
    { url: fileUrl, mediaErrorCode: null, isTimeout: true },
    'timeout',
    isNonEmptyChinese,
    'file: + isTimeout: true 应为 timeout',
  );
});

test('classifyMediaError：mediaErrorCode: 4 归为 decode-error', async () => {
  await assertMediaClassified(
    { url: '', mediaErrorCode: 4 },
    'decode-error',
    isNonEmptyChinese,
    'mediaErrorCode: 4（空 url）',
  );

  await assertMediaClassified(
    { url: 'https://example.invalid/clip.mp4', mediaErrorCode: 4, isTimeout: false },
    'decode-error',
    isNonEmptyChinese,
    'https 视频 MediaError code=4',
  );
});

test('classifyMediaError：isTimeout: true 归为 timeout', async () => {
  await assertMediaClassified(
    { url: '', isTimeout: true },
    'timeout',
    isNonEmptyChinese,
    'isTimeout: true（空 url）',
  );

  await assertMediaClassified(
    { url: 'https://example.invalid/slow.mp4', isTimeout: true },
    'timeout',
    isNonEmptyChinese,
    '带 url 的超时失败',
  );
});

test('classifyMediaError：普通 https 网络失败归为 unknown', async () => {
  await assertMediaClassified(
    { url: 'https://example.invalid/assets/poster.png' },
    'unknown',
    (msg) => typeof msg === 'string' && msg.trim().length > 0,
    '普通 https 图片加载失败',
  );

  await assertMediaClassified(
    { url: 'https://cdn.example.com/media/network-error.mp4' },
    'unknown',
    (msg) => typeof msg === 'string' && msg.trim().length > 0,
    '普通 https 视频网络失败',
  );
});

// ───────────────────────── 1b. collectVisibleAssetIds 可见性过滤（P1-01） ─────────────────────────

test('collectVisibleAssetIds：可见对象绑素材 A、隐藏对象（visible:false）绑素材 B 时只返回 A 不含 B', () => {
  const { collectVisibleAssetIds } = textureCacheMod;
  assert.equal(
    typeof collectVisibleAssetIds,
    'function',
    'textureCache.ts 必须导出 collectVisibleAssetIds 函数',
  );

  const assetA = makeAsset({ id: uniqueId('visible-a'), name: 'visible-a.png' });
  const assetB = makeAsset({ id: uniqueId('hidden-b'), name: 'hidden-b.png' });

  const visibleObj = makeSceneObject({
    id: uniqueId('obj-visible'),
    visible: true,
    media: {
      screen: makePlacement(assetA.id),
      emptySlot: makePlacement(null),
    },
  });
  // 第二个可见对象重复绑定 A，验证去重且不影响「只含 A」
  const secondVisibleObj = makeSceneObject({
    id: uniqueId('obj-visible-2'),
    visible: true,
    media: { screen: makePlacement(assetA.id) },
  });
  const hiddenObj = makeSceneObject({
    id: uniqueId('obj-hidden'),
    visible: false,
    media: {
      screen: makePlacement(assetB.id),
      back: makePlacement(assetB.id),
    },
  });

  withSceneState(
    { objects: [visibleObj, hiddenObj, secondVisibleObj], assets: [assetA, assetB] },
    (useSceneStore) => {
      // 前置自检：B 确实存在于场景素材中，且确实只绑定在 visible:false 的对象上
      const state = useSceneStore.getState();
      assert.ok(
        state.assets.some((a) => a.id === assetB.id),
        '前置自检：素材 B 必须在 store.assets 中，排除它才证明 visible:false 过滤生效',
      );
      assert.equal(hiddenObj.visible, false, '前置自检：绑定 B 的对象必须 visible:false');

      const ids = collectVisibleAssetIds();
      assert.ok(Array.isArray(ids), 'collectVisibleAssetIds() 必须返回数组');
      assert.ok(ids.includes(assetA.id), '可见对象绑定的素材 A 必须包含在返回结果中');
      assert.equal(ids.includes(assetB.id), false, '隐藏对象（visible:false）绑定的素材 B 不得包含在返回结果中');
      assert.deepEqual(ids, [assetA.id], `返回结果必须只含 A 且按 assetId 去重，实际为 ${JSON.stringify(ids)}`);

      // 隐藏对象也绑一份 A 时，A 仍因可见对象保留，B 依然被排除
      hiddenObj.media.alsoA = makePlacement(assetA.id);
      const idsWithSharedA = collectVisibleAssetIds();
      assert.deepEqual(idsWithSharedA, [assetA.id], '隐藏与可见共享 A 时仍只返回去重后的 A');
    },
  );
});

test('collectVisibleAssetIds：全部对象 visible:false（或场景为空）时返回空数组 []', () => {
  const { collectVisibleAssetIds } = textureCacheMod;
  assert.equal(typeof collectVisibleAssetIds, 'function', '必须导出 collectVisibleAssetIds');

  const assetB = makeAsset({ id: uniqueId('allhid-b'), name: 'hidden-b.png' });
  const assetC = makeAsset({ id: uniqueId('allhid-c'), name: 'hidden-c.png' });
  const objects = [
    makeSceneObject({ visible: false, media: { screen: makePlacement(assetB.id) } }),
    makeSceneObject({
      visible: false,
      media: { screen: makePlacement(assetC.id), back: makePlacement(assetB.id) },
    }),
  ];

  withSceneState({ objects, assets: [assetB, assetC] }, (useSceneStore) => {
    assert.ok(
      useSceneStore.getState().objects.every((o) => o.visible === false),
      '前置自检：场景内所有对象必须均为 visible:false',
    );
    assert.deepEqual(
      collectVisibleAssetIds(),
      [],
      '全部对象隐藏时 collectVisibleAssetIds() 必须返回空数组 []，不得让 idle 素材拖住导出门禁',
    );

    useSceneStore.setState({ objects: [] });
    assert.deepEqual(collectVisibleAssetIds(), [], '空场景 objects=[] 时也必须返回 []');
  });
});

// ───────────────────────── 2. waitForMediaSettled 语义 ─────────────────────────

test('waitForMediaSettled：空数组立即 resolve []（含省略 timeoutMs）', async () => {
  installDomMocks();
  const { waitForMediaSettled } = textureCacheMod;
  assert.equal(typeof waitForMediaSettled, 'function', 'textureCache.ts 必须导出 waitForMediaSettled');

  const t0 = performance.now();
  const r1 = await withTimeout(waitForMediaSettled([], 60), 1000, 'waitForMediaSettled([], 60)');
  const elapsed1 = performance.now() - t0;
  assert.deepEqual(r1, [], '空数组必须返回空数组 []');
  assert.ok(elapsed1 < 50, `空数组应立即 resolve，实际耗时 ${elapsed1.toFixed(1)}ms`);

  const t1 = performance.now();
  const r2 = await withTimeout(waitForMediaSettled([]), 1000, 'waitForMediaSettled([])');
  const elapsed2 = performance.now() - t1;
  assert.deepEqual(r2, [], '空数组（默认超时参数）必须返回空数组 []');
  assert.ok(elapsed2 < 50, `空数组（默认超时）应立即 resolve 而非等默认超时，实际耗时 ${elapsed2.toFixed(1)}ms`);
});

test('waitForMediaSettled：无失败素材（已 ready）时立即 resolve []，订阅通知与退订正常', async () => {
  installDomMocks({
    onImageSrc(img) {
      img.naturalWidth = 800;
      img.naturalHeight = 600;
      queueMicrotask(() => img.onload?.());
    },
  });

  const {
    loadMediaTexture,
    getMediaTextureSnapshot,
    getMediaLoadFailures,
    subscribeMediaLoadState,
    waitForMediaSettled,
  } = textureCacheMod;
  assert.equal(typeof getMediaLoadFailures, 'function', '必须导出 getMediaLoadFailures');
  assert.equal(typeof subscribeMediaLoadState, 'function', '必须导出 subscribeMediaLoadState');

  let notifications = 0;
  const unsubscribe = subscribeMediaLoadState(() => {
    notifications += 1;
  });
  assert.equal(typeof unsubscribe, 'function', 'subscribeMediaLoadState 必须返回退订函数');

  const okAsset = makeAsset({ id: uniqueId('ready'), name: 'ok.png' });
  await loadMediaTexture(okAsset);
  assert.equal(getMediaTextureSnapshot(okAsset.id).status, 'ready', '前置自检：素材应已 ready');
  assert.ok(notifications > 0, '素材加载成功进入终态时 subscribeMediaLoadState 监听器应被触发');
  assert.ok(
    !getMediaLoadFailures().some((f) => f.assetId === okAsset.id),
    '已就绪素材不应出现在 getMediaLoadFailures() 中',
  );

  unsubscribe();
  const afterUnsub = notifications;
  await loadMediaTexture(makeAsset({ id: uniqueId('ready2'), name: 'ok2.png' }));
  assert.equal(notifications, afterUnsub, '调用退订函数后监听器不应再被触发');

  const t0 = performance.now();
  const res = await withTimeout(waitForMediaSettled([okAsset.id], 1000), 1500, '已就绪无失败素材等待');
  const elapsed = performance.now() - t0;
  assert.deepEqual(res, [], '无失败素材时 waitForMediaSettled 必须返回 []');
  assert.ok(elapsed < 200, `无失败素材应立即 resolve 而非等满 timeoutMs，实际耗时 ${elapsed.toFixed(1)}ms`);

  const resDefault = await withTimeout(
    waitForMediaSettled([okAsset.id]),
    1500,
    '已就绪素材默认超时参数等待',
  );
  assert.deepEqual(resDefault, [], '默认 timeoutMs 下已就绪素材同样应立即返回 []');
});

test('waitForMediaSettled：file:// 图片失败登记 permission-denied，返回对应 MediaLoadFailure 且按入参过滤', async () => {
  installDomMocks({
    onImageSrc(img, url) {
      if (url.startsWith('file://')) {
        queueMicrotask(() => img.onerror?.(new Error('EPERM: mock local read failure')));
      } else {
        img.naturalWidth = 800;
        img.naturalHeight = 600;
        queueMicrotask(() => img.onload?.());
      }
    },
  });

  const { loadMediaTexture, getMediaLoadFailures, waitForMediaSettled } = textureCacheMod;
  const failAsset = makeAsset({
    id: uniqueId('fail-file'),
    name: 'photo-04.png',
    kind: 'image',
    url: 'file:///Users/x/Downloads/photo-04.png',
  });
  const okAsset = makeAsset({
    id: uniqueId('ok-other'),
    name: 'ok-other.png',
    url: 'https://example.invalid/ok-other.png',
  });

  await assert.rejects(loadMediaTexture(failAsset), '加载失败的素材 loadMediaTexture 应 reject');
  await waitUntil(
    () => getMediaLoadFailures().some((f) => f.assetId === failAsset.id),
    1000,
    'file:// 失败记录进入 getMediaLoadFailures()',
  );

  const registered = getMediaLoadFailures().filter((f) => f.assetId === failAsset.id);
  assert.equal(registered.length, 1, 'getMediaLoadFailures() 应按 assetId 去重，同一素材只有 1 条失败记录');
  assert.equal(registered[0].code, 'permission-denied', 'file:// 失败登记原因码应为 permission-denied');
  assert.match(registered[0].message, /权限|移动/, '登记的中文原因应包含「权限」或「移动」');

  await loadMediaTexture(okAsset);

  const res = await withTimeout(waitForMediaSettled([failAsset.id], 1000), 2000, '含失败素材等待');
  assert.ok(Array.isArray(res), 'waitForMediaSettled 返回值必须是数组');
  const hit = res.find((f) => f.assetId === failAsset.id);
  assert.ok(hit, '存在失败记录时，waitForMediaSettled 必须返回该 assetId 对应的 MediaLoadFailure');
  assert.equal(hit.code, 'permission-denied');
  assert.match(hit.message, /权限|移动/);
  assert.equal(hit.name, failAsset.name, 'MediaLoadFailure.name 应与素材名一致');
  assert.equal(hit.url, failAsset.url, 'MediaLoadFailure.url 应与素材 url 一致');

  // 契约：只含入参 assetIds 范围内的失败项
  const onlyOk = await withTimeout(waitForMediaSettled([okAsset.id], 500), 1000, '仅传无失败素材');
  assert.deepEqual(onlyOk, [], '入参不含失败素材时不应把其他素材的失败项带出来');

  const mixed = await withTimeout(
    waitForMediaSettled([okAsset.id, failAsset.id], 500),
    1000,
    '混合传入成功与失败素材',
  );
  assert.deepEqual(
    mixed.map((f) => f.assetId),
    [failAsset.id],
    '混合传入时只返回入参范围内失败素材的清单',
  );
});

test('waitForMediaSettled：视频 MediaError code=4 失败登记 decode-error 并可被等待返回', async () => {
  installDomMocks({
    onVideoLoad(video) {
      queueMicrotask(() => {
        video.error = { code: 4, message: 'MEDIA_ERR_SRC_NOT_SUPPORTED' };
        video.dispatch('error');
      });
    },
  });

  const { loadMediaTexture, getMediaLoadFailures, waitForMediaSettled } = textureCacheMod;
  const vAsset = makeAsset({
    id: uniqueId('fail-video'),
    name: 'broken-codec.mp4',
    kind: 'video',
    url: 'https://example.invalid/broken-codec.mp4',
    width: 1920,
    height: 1080,
  });

  await assert.rejects(loadMediaTexture(vAsset), '视频解码失败时 loadMediaTexture 应 reject');
  await waitUntil(
    () => getMediaLoadFailures().some((f) => f.assetId === vAsset.id),
    1000,
    '视频失败记录进入 getMediaLoadFailures()',
  );

  const entry = getMediaLoadFailures().find((f) => f.assetId === vAsset.id);
  assert.equal(entry?.code, 'decode-error', 'MediaError.code === 4 的视频失败应登记为 decode-error');
  assert.ok(isNonEmptyChinese(entry?.message ?? ''), 'decode-error 的 message 应为可读中文原因');

  const res = await withTimeout(waitForMediaSettled([vAsset.id], 1000), 2000, 'decode-error 素材等待');
  const hit = res.find((f) => f.assetId === vAsset.id);
  assert.ok(hit, 'waitForMediaSettled 应返回该视频的失败项');
  assert.equal(hit.code, 'decode-error');
  assert.equal(hit.name, vAsset.name);
  assert.equal(hit.url, vAsset.url);
});

test('waitForMediaSettled：素材一直停在 loading 时 60ms 超时返回长度为 1 且 code 为 timeout 的数组（P2-01）', async () => {
  // 先制造一条失败记录，验证超时返回时仍带回入参范围内的已知失败项
  installDomMocks({
    onImageSrc(img, url) {
      if (url.includes('will-fail')) {
        queueMicrotask(() => img.onerror?.(new Error('mock fail')));
      }
      // 其余 url 永不回调 onload / onerror，保持 loading（15s 内部加载超时也不会在测试窗口内触发）
    },
  });

  const {
    loadMediaTexture,
    getMediaTextureSnapshot,
    getMediaLoadFailures,
    waitForMediaSettled,
  } = textureCacheMod;

  const failFirst = makeAsset({
    id: uniqueId('already-failed'),
    name: 'will-fail.png',
    url: 'https://example.invalid/will-fail.png',
  });
  await assert.rejects(loadMediaTexture(failFirst));
  await waitUntil(
    () => getMediaLoadFailures().some((f) => f.assetId === failFirst.id),
    1000,
    '预置失败记录完成',
  );

  const stuck = makeAsset({
    id: uniqueId('stuck-loading'),
    name: 'stuck.png',
    url: 'https://example.invalid/stuck-loading.png',
  });
  // 挂起的 loadMediaTexture 在缓存销毁时会 reject（取消加载），提前挂 catch 防 unhandledRejection
  const pendingLoad = loadMediaTexture(stuck);
  pendingLoad.catch(() => {});

  assert.equal(
    getMediaTextureSnapshot(stuck.id).status,
    'loading',
    '前置自检：测试素材必须确实处于 loading 状态，确保测到超时分支而非空跑',
  );

  const t0 = performance.now();
  const res = await withTimeout(
    waitForMediaSettled([stuck.id], 60),
    2000,
    'waitForMediaSettled([loadingId], 60)',
  );
  const elapsed = performance.now() - t0;

  // P2-01：严禁用 res.every(...) 让 [] 空集 vacuous pass——必须显式断言长度为 1 且 code === 'timeout'
  assert.ok(Array.isArray(res), '超时后 resolve 的结果必须是数组');
  assert.equal(
    res.length,
    1,
    `单个 loading 素材超时后必须返回长度为 1 的失败数组（不得为空数组），实际返回 ${JSON.stringify(res)}`,
  );
  assert.equal(res[0].assetId, stuck.id, '超时返回项的 assetId 必须等于仍在 loading 的素材 id');
  assert.equal(res[0].code, 'timeout', '超时返回项的 code 必须为 "timeout"');
  assert.ok(isNonEmptyChinese(res[0].message), '超时返回项的 message 应为可读中文原因');
  assert.ok(
    elapsed >= 40,
    `素材仍在 loading 时不应立刻返回（应立即等待终态或超时），实际过早返回 ${elapsed.toFixed(1)}ms`,
  );
  assert.ok(
    elapsed < 1000,
    `应在短超时（60ms）后按时 resolve 而不是永久悬挂或长等，实际耗时 ${elapsed.toFixed(1)}ms`,
  );

  assert.equal(
    getMediaTextureSnapshot(stuck.id).status,
    'loading',
    '前置自检：第一次超时返回后素材仍处于 loading，第二次混合等待同样走超时分支',
  );
  const resWithKnownFailure = await withTimeout(
    waitForMediaSettled([stuck.id, failFirst.id], 60),
    2000,
    'loading 素材与已失败素材混合等待',
  );
  assert.ok(Array.isArray(resWithKnownFailure), '混合等待超时返回数组');
  assert.equal(
    resWithKnownFailure.length,
    2,
    '混合等待（1 个 loading + 1 个已失败）超时时应返回 2 条记录（已知失败 + 补记 timeout）',
  );
  const stuckFailure = resWithKnownFailure.find((f) => f?.assetId === stuck.id);
  assert.ok(stuckFailure, '混合等待超时返回清单必须包含仍在 loading 的素材');
  assert.equal(stuckFailure.code, 'timeout', '混合等待中超时素材的 code 必须为 timeout');
  const knownFailure = resWithKnownFailure.find((f) => f?.assetId === failFirst.id);
  assert.ok(knownFailure, '超时结束时返回的失败清单应包含入参范围内已记录的失败项');
});

// ───────────────────────── 3. 源码契约断言（防回归） ─────────────────────────

test('源码契约：src/three/media/index.ts 导出 getMediaLoadFailures / subscribeMediaLoadState / waitForMediaSettled', async () => {
  const code = stripComments(readSource('src/three/media/index.ts'));
  const required = ['getMediaLoadFailures', 'subscribeMediaLoadState', 'waitForMediaSettled'];

  const exportBlocks = [...code.matchAll(/\bexport\s*\{([^}]*)\}/g)].map((m) => m[1]);
  assert.ok(exportBlocks.length > 0, 'src/three/media/index.ts 应存在 export { ... } 导出块');

  for (const name of required) {
    const inNamedBlock = exportBlocks.some((block) =>
      new RegExp(`\\b${name}\\b`).test(block),
    );
    const viaStar = new RegExp(
      `\\bexport\\s*\\*\\s*from\\s*['"][^'"]*textureCache['"]`,
    ).test(code);
    assert.ok(
      inNamedBlock || viaStar,
      `src/three/media/index.ts 必须导出 ${name}（具名 export 块中未找到）`,
    );
  }

  // 运行时复核 barrel 实际可用（防止只写类型导出或未接线）
  for (const name of required) {
    assert.equal(
      typeof mediaBarrelMod[name],
      'function',
      `运行时 src/three/media/index.ts 未实际导出可调用的 ${name}`,
    );
  }
  assert.ok(Array.isArray(mediaBarrelMod.getMediaLoadFailures()), 'barrel getMediaLoadFailures() 应返回数组');
  const barrelEmpty = await withTimeout(
    mediaBarrelMod.waitForMediaSettled([], 50),
    1000,
    'barrel waitForMediaSettled([])',
  );
  assert.deepEqual(barrelEmpty, [], 'barrel 的 waitForMediaSettled([]) 应 resolve []');
});

test('源码契约：runCliJob.ts 用 collectVisibleAssetIds 并 await waitForMediaSettled，日志前缀 [vitrine-cli]', () => {
  const code = stripComments(readSource('src/cli-runner/runCliJob.ts'));

  assert.match(
    code,
    /from\s*['"][^'"]*three\/media[^'"]*['"]/,
    'runCliJob.ts 应从 three/media（barrel 或 textureCache）引入媒体模块',
  );

  // P2-05：不仅存在调用，而且每一处 waitForMediaSettled(...) 调用都必须被直接 await（排除函数声明/import）
  assert.match(
    code,
    /\bawait\s+waitForMediaSettled\s*\(/,
    'runCliJob.ts 必须写 `await waitForMediaSettled(...)` 等待媒体门禁完成',
  );
  const settledCalls = [...code.matchAll(/\bwaitForMediaSettled\s*\(/g)];
  assert.ok(settledCalls.length > 0, 'runCliJob.ts 必须实际调用 waitForMediaSettled(...)');
  for (const call of settledCalls) {
    assert.match(
      code.slice(0, call.index),
      /\bawait\s+$/,
      'runCliJob.ts 中所有 waitForMediaSettled(...) 调用点都必须紧跟在 await 之后（不允许裸调用后落入微任务竞态）',
    );
  }

  // P1-01 / P2-05：必须引入并实际调用 collectVisibleAssetIds()，且在 waitForMediaSettled 门禁处使用其结果
  assert.match(
    code,
    /import\s+[^;]*\bcollectVisibleAssetIds\b[^;]*from\s*['"][^'"]*media(?:\/textureCache)?['"]/,
    'runCliJob.ts 必须从媒体模块导入 collectVisibleAssetIds',
  );
  assert.match(
    code,
    /\bcollectVisibleAssetIds\s*\(\s*\)/,
    'runCliJob.ts 必须实际调用 collectVisibleAssetIds() 收集可见对象素材',
  );
  const awaitedSettledIdx = code.search(/\bawait\s+waitForMediaSettled\s*\(/);
  const gateWindow = code.slice(Math.max(0, awaitedSettledIdx - 800), awaitedSettledIdx + 200);
  assert.match(
    gateWindow,
    /\bcollectVisibleAssetIds\s*\(\s*\)/,
    'await waitForMediaSettled(...) 门禁附近必须使用 collectVisibleAssetIds() 的结果（不能只调用后弃置、仍传全量对象素材）',
  );

  assert.ok(code.includes('[vitrine-cli]'), 'runCliJob.ts 日志前缀必须保留 [vitrine-cli]');
  assert.match(
    code,
    /console\.(?:log|error|warn)\s*\(\s*[`'"]\[vitrine-cli\]/,
    'runCliJob.ts 的控制台日志输出必须继续使用 [vitrine-cli] 前缀',
  );

  // 冻结不变量（.crew-vitrine-media1.md 二 / .crew-vitrine-fix2.md）：画幅防拉伸守卫必须被实际 await 调用，而非只留函数声明
  assert.match(
    code,
    /\bawait\s+waitForCanvasAspectSync\s*\(/,
    '冻结不变量：runCliJob.ts 必须以 `await waitForCanvasAspectSync(...)` 实际调用画幅同步守卫',
  );
});

// ───────────────────────── 4. seekVideosForExport 可见性过滤与驱逐安全退出（R2-P1-01） ─────────────────────────

/**
 * 异步场景安全的状态注入：现有 withSceneState 的 finally 会在同步返回 Promise 时立即还原 objects/assets，
 * 这里显式 await run 完成后再 restoreSceneState + disposeMediaCache，确保异步 seek 期间场景状态不被提前还原。
 */
async function withSceneStateAsync({ objects, assets }, run) {
  const useSceneStore = sceneStoreMod.useSceneStore;
  savedSceneState = {
    objects: useSceneStore.getState().objects,
    assets: useSceneStore.getState().assets,
  };
  try {
    useSceneStore.setState({ objects, assets });
    return await run(useSceneStore);
  } finally {
    restoreSceneState();
    try {
      textureCacheMod?.disposeMediaCache?.();
    } catch {
      // 忽略清理阶段异常
    }
  }
}

/**
 * 视频 mock 增强：让 mock 视频真实进入 ready（loadeddata + readyState=2），
 * 并用 getter/setter 追踪 currentTime 写入次数（每次赋值 = 一次 seek 尝试）与 seeked 派发次数。
 * state.onSeekWrite(video, value, writeIndex, state) 决定每次写入后是否/何时派发 seeked 或 error。
 */
function createVideoSeekMock() {
  const videos = [];
  const states = new Map();

  installDomMocks({
    onVideoLoad(video) {
      // cleanupVideoElement 会 removeAttribute('src') 后再 load()，空 src 不触发加载回调
      if (!video._src) return;
      let state = states.get(video);
      if (!state) {
        let currentTimeValue = video.currentTime || 0;
        state = {
          writes: 0,
          history: [],
          seekedCount: 0,
          onSeekWrite: null,
        };
        states.set(video, state);
        Object.defineProperty(video, 'currentTime', {
          configurable: true,
          enumerable: true,
          get() {
            return currentTimeValue;
          },
          set(value) {
            currentTimeValue = Number(value);
            state.writes += 1;
            state.history.push(currentTimeValue);
            if (typeof state.onSeekWrite === 'function') {
              state.onSeekWrite(video, currentTimeValue, state.writes, state);
            }
          },
        });
        const origDispatch = video.dispatch;
        video.dispatch = function (type) {
          if (type === 'seeked') state.seekedCount += 1;
          return origDispatch.call(this, type);
        };
        videos.push(video);
        // 默认：写入 currentTime 后在微任务中异步派发 seeked（模拟真实解码完成事件）
        state.onSeekWrite = (v) => {
          queueMicrotask(() => {
            if (v._src) v.dispatch('seeked');
          });
        };
      }
      video.duration = 10;
      video.videoWidth = 1920;
      video.videoHeight = 1080;
      video.readyState = 2;
      queueMicrotask(() => {
        if (video._src) video.dispatch('loadeddata');
      });
    },
  });

  return {
    videos,
    stateOf(video) {
      const state = states.get(video);
      assert.ok(state, 'mock video 必须已被追踪');
      return state;
    },
    singleVideo() {
      assert.equal(videos.length, 1, `前置自检：应只创建 1 个 video 元素，实际 ${videos.length}`);
      return videos[0];
    },
  };
}

function listenerCount(video, type) {
  return video._listeners.get(type)?.size ?? 0;
}

/**
 * 监控一次导出窗口内的监听器与定时器：
 * - 记录窗口内 addEventListener 注册的所有 seeked / error 回调引用，结束后逐一断言已从 _listeners 移除；
 * - 对比 seeked / error 监听器总数不超过导出前基线（不残留临时监听器）；
 * - 包装 setTimeout / clearTimeout 跟踪本窗口内仍存活（未触发也未 clearTimeout）的定时器，断言为 0。
 * 所有包装均在 restore() 中复原，失败时也会清理残留句柄，绝不悬挂测试进程。
 */
function monitorExportResources(video) {
  const baselineSeekedCount = listenerCount(video, 'seeked');
  const baselineErrorCount = listenerCount(video, 'error');
  const addedSeeked = new Set();
  const addedError = new Set();

  const origAdd = video.addEventListener;
  video.addEventListener = function (type, fn, ...rest) {
    if (type === 'seeked') addedSeeked.add(fn);
    if (type === 'error') addedError.add(fn);
    return origAdd.call(this, type, fn, ...rest);
  };

  const pendingTimers = new Set();
  const origSetTimeout = globalThis.setTimeout;
  const origClearTimeout = globalThis.clearTimeout;
  globalThis.setTimeout = function (cb, ms, ...rest) {
    let handle = null;
    const wrapped = (...cbArgs) => {
      pendingTimers.delete(handle);
      if (typeof cb === 'function') return cb(...cbArgs);
      return undefined;
    };
    handle = origSetTimeout(wrapped, ms, ...rest);
    pendingTimers.add(handle);
    return handle;
  };
  globalThis.clearTimeout = function (handle) {
    pendingTimers.delete(handle);
    return origClearTimeout(handle);
  };

  let restored = false;
  return {
    addedSeeked,
    addedError,
    assertClean(label, { expectSeekRegistered = null } = {}) {
      for (const fn of addedSeeked) {
        assert.equal(
          video._listeners.get('seeked')?.has(fn) ?? false,
          false,
          `${label}：seekVideoEntryForExport 注册的 seeked 临时监听器未移除（计数未归零）`,
        );
      }
      for (const fn of addedError) {
        assert.equal(
          video._listeners.get('error')?.has(fn) ?? false,
          false,
          `${label}：seekVideoEntryForExport 注册的 error 临时监听器未移除（计数未归零）`,
        );
      }
      assert.ok(
        listenerCount(video, 'seeked') <= baselineSeekedCount,
        `${label}：seeked 监听器总数不应高于导出前基线（基线 ${baselineSeekedCount}，实际 ${listenerCount(video, 'seeked')}）`,
      );
      assert.ok(
        listenerCount(video, 'error') <= baselineErrorCount,
        `${label}：error 监听器总数不应高于导出前基线（基线 ${baselineErrorCount}，实际 ${listenerCount(video, 'error')}）`,
      );
      if (expectSeekRegistered === true) {
        assert.ok(
          addedSeeked.size >= 1 && addedError.size >= 1,
          `${label}：前置自检——seekVideoEntryForExport 必须实际注册过 seeked/error 监听器，避免空集假通过`,
        );
      } else if (expectSeekRegistered === false) {
        assert.equal(addedSeeked.size, 0, `${label}：被跳过未 seek 的视频不应注册 seeked 监听器`);
        assert.equal(addedError.size, 0, `${label}：被跳过未 seek 的视频不应注册 error 监听器`);
      }
      assert.equal(
        pendingTimers.size,
        0,
        `${label}：导出 seek 结束后不应残留未清理的定时器（当前仍存活 ${pendingTimers.size} 个）`,
      );
    },
    restore() {
      if (restored) return;
      restored = true;
      globalThis.setTimeout = origSetTimeout;
      globalThis.clearTimeout = origClearTimeout;
      for (const handle of pendingTimers) origClearTimeout(handle);
      pendingTimers.clear();
      delete video.addEventListener;
    },
  };
}

function makeVideoAsset(overrides = {}) {
  return makeAsset({
    kind: 'video',
    name: 'mock-video.mp4',
    url: `https://example.invalid/${uniqueId('clip')}.mp4`,
    width: 1920,
    height: 1080,
    ...overrides,
  });
}

async function loadReadyVideoAsset(asset) {
  await textureCacheMod.loadMediaTexture(asset);
  assert.equal(
    textureCacheMod.getMediaTextureSnapshot(asset.id).status,
    'ready',
    `前置自检：视频素材 ${asset.name} 必须已进入 ready`,
  );
  // 让加载阶段 syncVideoEntry 触发的微任务 seeked 全部排空，避免混入导出窗口计数
  await new Promise((r) => setTimeout(r, 0));
}

test('seekVideosForExport：已就绪视频隐藏后立即导出（仍在 15s 空闲宽限期内）跳过 seek 并正常 resolve', async () => {
  const { seekVideosForExport, collectVisibleAssetIds, getMediaCacheStats } = textureCacheMod;
  assert.equal(typeof seekVideosForExport, 'function', 'textureCache.ts 必须导出 seekVideosForExport');

  const mock = createVideoSeekMock();
  const asset = makeVideoAsset({ id: uniqueId('hide-seek'), name: 'hidden-in-grace-period.mp4' });
  const obj = makeSceneObject({
    id: uniqueId('obj-hide-seek'),
    visible: true,
    media: { screen: makePlacement(asset.id) },
  });

  await withSceneStateAsync({ objects: [obj], assets: [asset] }, async (useSceneStore) => {
    await loadReadyVideoAsset(asset);
    const video = mock.singleVideo();
    const state = mock.stateOf(video);
    assert.ok(video.readyState >= 2, '前置自检：视频 readyState >= 2');
    assert.equal(video.duration, 10, '前置自检：mock 视频时长已就绪为 10s');

    // 先可见进入 ready，随后将引用它的唯一对象设为 visible:false（不触发卸载 release，缓存仍在 15s 宽限期）
    useSceneStore.setState({ objects: [{ ...obj, visible: false }] });
    assert.ok(!collectVisibleAssetIds().includes(asset.id), '前置自检：隐藏后素材不在 collectVisibleAssetIds() 中');
    const cached = getMediaCacheStats().entries.find((e) => e.id === asset.id);
    assert.equal(cached?.status, 'ready', '前置自检：隐藏后条目仍在缓存且保持 ready（处于 15s 空闲宽限期）');

    const writesBefore = state.writes;
    const seekedBefore = state.seekedCount;
    const currentTimeBefore = video.currentTime;

    const monitor = monitorExportResources(video);
    try {
      await withTimeout(
        seekVideosForExport(0.5, 50),
        1000,
        '已隐藏视频 seekVideosForExport(0.5, 50)',
      );
      assert.equal(state.writes - writesBefore, 0, '隐藏后导出不得对该视频发起 seek（currentTime 写入/seek 计数必须为 0）');
      assert.equal(video.currentTime, currentTimeBefore, '隐藏后导出不得改写视频 currentTime');
      assert.ok(Math.abs(video.currentTime - 0.5) > 1e-4, '隐藏后视频 currentTime 不应跳到导出目标 0.5s');
      assert.equal(state.seekedCount - seekedBefore, 0, '隐藏后导出期间不应有该视频的 seeked 完成');
      monitor.assertClean('隐藏跳过路径', { expectSeekRegistered: false });
    } finally {
      monitor.restore();
    }
  });
});

test('seekVideosForExport：可见对象 A 与隐藏对象 B 共享同一视频素材时正常 seek 且只处理一次', async () => {
  const { seekVideosForExport, collectVisibleAssetIds } = textureCacheMod;
  const mock = createVideoSeekMock();
  const asset = makeVideoAsset({ id: uniqueId('shared-video'), name: 'shared-video.mp4' });

  const objA = makeSceneObject({
    id: uniqueId('obj-share-a'),
    visible: true,
    media: { screen: makePlacement(asset.id) },
  });
  const objB = makeSceneObject({
    id: uniqueId('obj-share-b'),
    visible: false,
    media: {
      screen: makePlacement(asset.id),
      back: makePlacement(asset.id),
    },
  });

  await withSceneStateAsync({ objects: [objA, objB], assets: [asset] }, async (useSceneStore) => {
    await loadReadyVideoAsset(asset);
    const video = mock.singleVideo();
    const state = mock.stateOf(video);
    // 同一素材只创建一个缓存 video 元素，不因 A/B 多处引用重复创建
    assert.equal(mock.videos.length, 1, '同一素材被多处引用也只创建一个缓存 video 实例');
    assert.ok(collectVisibleAssetIds().includes(asset.id), '前置自检：因可见对象 A，素材仍在可见集合中');
    const referencingObjs = useSceneStore.getState().objects.filter((o) =>
      Object.values(o.media).some((slot) => slot?.assetId === asset.id),
    );
    assert.equal(referencingObjs.length, 2, '前置自检：场景中确有 A、B 两个对象引用同一视频素材');
    assert.ok(Math.abs(video.currentTime - 0.5) > 1e-3, '前置自检：当前位置不在 0.5s，不会走快速返回分支');

    const writesBefore = state.writes;
    const seekedBefore = state.seekedCount;
    const monitor = monitorExportResources(video);
    try {
      await withTimeout(seekVideosForExport(0.5, 200), 1500, '共享素材 seekVideosForExport(0.5, 200)');
      assert.equal(
        state.writes - writesBefore,
        1,
        '可见 A + 隐藏 B 共享同一视频素材时，该视频应正常 seek 且 currentTime 只被赋值 1 次',
      );
      assert.equal(state.seekedCount - seekedBefore, 1, '共享素材只完成一次 seeked');
      assert.ok(Math.abs(video.currentTime - 0.5) < 1e-6, `seek 后 currentTime 应到达 0.5s，实际 ${video.currentTime}`);
      monitor.assertClean('共享素材单次 seek 成功路径', { expectSeekRegistered: true });
      assert.equal(monitor.addedSeeked.size, 1, '只启动了一次 seek 任务（1 个临时 seeked 监听器）');
    } finally {
      monitor.restore();
    }
  });
});

test('seekVideosForExport：seek 进行中 evictMediaTexture 驱逐且未派发 seeked 时安全 resolve 且不二次重试', async () => {
  const { seekVideosForExport, evictMediaTexture } = textureCacheMod;
  assert.equal(typeof evictMediaTexture, 'function', 'textureCache.ts 必须导出 evictMediaTexture');

  const mock = createVideoSeekMock();
  const asset = makeVideoAsset({ id: uniqueId('evict-seek'), name: 'evict-during-seek.mp4' });
  const obj = makeSceneObject({
    visible: true,
    media: { screen: makePlacement(asset.id) },
  });

  await withSceneStateAsync({ objects: [obj], assets: [asset] }, async () => {
    await loadReadyVideoAsset(asset);
    const video = mock.singleVideo();
    const state = mock.stateOf(video);
    assert.ok(Math.abs(video.currentTime - 0.5) > 1e-3, '前置自检：当前位置不在 0.5s，会真正进入 seek');

    // 关闭自动 seeked：本次 seek 发起后不派发任何 seeked
    state.onSeekWrite = () => {};
    const writesBefore = state.writes;
    const seekedBefore = state.seekedCount;

    const monitor = monitorExportResources(video);
    try {
      const exportPromise = seekVideosForExport(0.5, 60);
      // 立即挂处理函数，杜绝任何 unhandledRejection
      const tracked = exportPromise.then(
        () => ({ ok: true }),
        (err) => ({ ok: false, err }),
      );

      // seekVideosForExport 为 async 函数，同步执行段已完成第 1 次 currentTime 赋值与监听器注册
      assert.equal(state.writes - writesBefore, 1, '前置自检：驱逐前已发起第 1 次 seek');
      assert.equal(listenerCount(video, 'seeked'), 2, '前置自检：seek 进行中除运行期监听器外已挂载 1 个临时 seeked 监听器');

      evictMediaTexture(asset.id);
      assert.equal(textureCacheMod.getMediaTextureSnapshot(asset.id).status, 'idle', '前置自检：条目已被驱逐回收');
      assert.equal(video._src, '', '前置自检：已释放视频 src 已清空');

      // 不派发 seeked；等待超时定时器分支识别 isStale() 后按 evicted 结束
      const outcome = await withTimeout(tracked, 1000, 'seek 中驱逐后 seekVideosForExport');
      assert.equal(outcome.ok, true, `被驱逐旧实例必须正常 resolve 而非抛超时错误，实际 reject：${outcome.err?.message}`);
      assert.equal(
        state.writes - writesBefore,
        1,
        '驱逐后不得对已释放视频发起第 2 次 seek 重试（currentTime 写入总次数须保持 1）',
      );
      assert.equal(state.seekedCount - seekedBefore, 0, '全程未派发 seeked');
      assert.equal(listenerCount(video, 'seeked'), 0, '结束后旧 video 上 seeked 监听器全部移除（含运行期与临时监听器）');
      assert.equal(listenerCount(video, 'error'), 0, '结束后旧 video 上 error 监听器计数为 0');
      monitor.assertClean('seek 中驱逐安全退出路径', { expectSeekRegistered: true });
    } finally {
      monitor.restore();
    }
  });
});

test('seekVideosForExport：可见视频首次 seek 超时不派发 seeked、第二次 seek 派发 seeked 后正常 resolve（共尝试 2 次）', async () => {
  const { seekVideosForExport } = textureCacheMod;
  const mock = createVideoSeekMock();
  const asset = makeVideoAsset({ id: uniqueId('retry-ok'), name: 'first-timeout-retry-ok.mp4' });
  const obj = makeSceneObject({
    visible: true,
    media: { screen: makePlacement(asset.id) },
  });

  await withSceneStateAsync({ objects: [obj], assets: [asset] }, async () => {
    await loadReadyVideoAsset(asset);
    const video = mock.singleVideo();
    const state = mock.stateOf(video);
    assert.ok(Math.abs(video.currentTime - 0.5) > 1e-3, '前置自检：当前位置不在 0.5s，会真正进入 seek');

    let attempts = 0;
    state.onSeekWrite = (v) => {
      attempts += 1;
      if (attempts === 1) return; // 第 1 次不派发 seeked，等待 timeoutMs 超时
      queueMicrotask(() => {
        if (v._src) v.dispatch('seeked'); // 第 2 次派发 seeked
      });
    };

    const writesBefore = state.writes;
    const monitor = monitorExportResources(video);
    try {
      await withTimeout(seekVideosForExport(0.5, 40), 1500, '首次超时二次成功 seekVideosForExport');
      assert.equal(attempts, 2, `首次超时后应重试 1 次，总 seek 尝试次数必须为 2，实际 ${attempts}`);
      assert.equal(state.writes - writesBefore, 2, 'currentTime 总写入次数（seek 次数）应为 2');
      assert.ok(Math.abs(video.currentTime - 0.5) < 1e-6, '第二次 seek 后 currentTime 到达目标时间 0.5s');
      assert.equal(monitor.addedSeeked.size, 2, '两次尝试分别注册了 1 个临时 seeked 监听器');
      assert.equal(monitor.addedError.size, 2, '两次尝试分别注册了 1 个临时 error 监听器');
      monitor.assertClean('首次超时重试成功路径', { expectSeekRegistered: true });
    } finally {
      monitor.restore();
    }
  });
});

test('seekVideosForExport：可见视频连续两次 seek 均超时时 reject，错误信息包含素材名与「超时」', async () => {
  const { seekVideosForExport } = textureCacheMod;
  const mock = createVideoSeekMock();
  const assetName = '连续超时素材-clip-R2.mp4';
  const asset = makeVideoAsset({ id: uniqueId('always-timeout'), name: assetName });
  const obj = makeSceneObject({
    visible: true,
    media: { screen: makePlacement(asset.id) },
  });

  await withSceneStateAsync({ objects: [obj], assets: [asset] }, async () => {
    await loadReadyVideoAsset(asset);
    const video = mock.singleVideo();
    const state = mock.stateOf(video);
    assert.ok(Math.abs(video.currentTime - 0.5) > 1e-3, '前置自检：当前位置不在 0.5s，会真正进入 seek');

    let attempts = 0;
    state.onSeekWrite = () => {
      attempts += 1; // 两次都不派发 seeked
    };

    const monitor = monitorExportResources(video);
    try {
      await assert.rejects(
        withTimeout(seekVideosForExport(0.5, 30), 1000, '连续两次超时 seekVideosForExport'),
        (err) => {
          assert.ok(err instanceof Error, 'reject 原因必须为 Error 实例');
          assert.ok(err.message.includes(assetName), `错误信息必须包含素材名「${assetName}」，实际：${err.message}`);
          assert.ok(err.message.includes('超时'), `错误信息必须包含「超时」，实际：${err.message}`);
          return true;
        },
      );
      assert.equal(attempts, 2, `连续两次超时后才 reject：总 seek 尝试次数必须为 2，实际 ${attempts}`);
      assert.equal(monitor.addedSeeked.size, 2, '两次超时尝试共注册 2 个临时 seeked 监听器');
      assert.equal(monitor.addedError.size, 2, '两次超时尝试共注册 2 个临时 error 监听器');
      monitor.assertClean('连续两次超时 reject 路径', { expectSeekRegistered: true });
    } finally {
      monitor.restore();
    }
  });
});

test('seekVideosForExport：各结束路径资源清理（seeked/error 临时监听器计数归零、无残留定时器）', async () => {
  const { seekVideosForExport, evictMediaTexture, disposeMediaCache } = textureCacheMod;
  const useSceneStore = sceneStoreMod.useSceneStore;
  const mock = createVideoSeekMock();

  // 每条子路径都在干净的缓存与场景状态下独立执行，覆盖所有 settle/throw 出口
  const paths = [
    {
      label: '隐藏对象跳过路径（不进入 seekVideoEntryForExport）',
      hidden: true,
      timeoutMs: 30,
      expectSeekRegistered: false,
      outcome: 'resolve',
      expectedAttempts: 0,
      afterEvicted: false,
    },
    {
      label: 'onSeeked 成功路径',
      timeoutMs: 60,
      configure(state) {
        state.onSeekWrite = (v) => {
          queueMicrotask(() => {
            if (v._src) v.dispatch('seeked');
          });
        };
      },
      outcome: 'resolve',
      expectedAttempts: 1,
      expectedRegistrations: 1,
      afterEvicted: false,
    },
    {
      label: 'evictMediaTexture 驱逐后 onSeeked 触发（isStale 分支 resolve evicted）路径',
      timeoutMs: 60,
      configure(state) {
        state.onSeekWrite = () => {};
      },
      onStarted({ asset, video }) {
        evictMediaTexture(asset.id);
        video.dispatch('seeked');
      },
      outcome: 'resolve',
      expectedAttempts: 1,
      expectedRegistrations: 1,
      afterEvicted: true,
    },
    {
      label: 'evictMediaTexture 驱逐后超时定时器触发（timer 分支 resolve evicted）路径',
      timeoutMs: 30,
      configure(state) {
        state.onSeekWrite = () => {};
      },
      onStarted({ asset }) {
        evictMediaTexture(asset.id);
      },
      outcome: 'resolve',
      expectedAttempts: 1,
      expectedRegistrations: 1,
      afterEvicted: true,
    },
    {
      label: 'disposeMediaCache 驱逐后旧实例 error 触发（onError 的 isStale 分支 resolve evicted）路径',
      timeoutMs: 60,
      configure(state) {
        state.onSeekWrite = () => {};
      },
      onStarted({ asset, video }) {
        disposeMediaCache();
        video.dispatch('error');
      },
      outcome: 'resolve',
      expectedAttempts: 1,
      expectedRegistrations: 1,
      afterEvicted: true,
    },
    {
      label: '可见实例解码错误 onError reject（非驱逐 error 分支）路径',
      timeoutMs: 200,
      configure(state) {
        state.onSeekWrite = (v) => {
          queueMicrotask(() => v.dispatch('error'));
        };
      },
      outcome: 'reject',
      rejectKeyword: '解码失败',
      expectedAttempts: 1,
      expectedRegistrations: 1,
      afterEvicted: false,
    },
    {
      label: '首次超时定时器清理 + 第二次 onSeeked 清理（重试成功）路径',
      timeoutMs: 30,
      configure(state) {
        let n = 0;
        state.onSeekWrite = (v) => {
          n += 1;
          if (n === 1) return;
          queueMicrotask(() => {
            if (v._src) v.dispatch('seeked');
          });
        };
      },
      outcome: 'resolve',
      expectedAttempts: 2,
      expectedRegistrations: 2,
      afterEvicted: false,
    },
    {
      label: '连续两次超时 reject（maxAttempts 耗尽 throw）路径',
      timeoutMs: 25,
      configure(state) {
        state.onSeekWrite = () => {};
      },
      outcome: 'reject',
      rejectKeyword: '超时',
      expectedAttempts: 2,
      expectedRegistrations: 2,
      afterEvicted: false,
    },
  ];

  await withSceneStateAsync({ objects: [], assets: [] }, async () => {
    for (const item of paths) {
      disposeMediaCache();
      const asset = makeVideoAsset({
        id: uniqueId('cleanup-path'),
        name: `cleanup-${item.expectedAttempts}-${uniqueId('n')}.mp4`,
      });
      const obj = makeSceneObject({
        visible: !item.hidden,
        media: { screen: makePlacement(asset.id) },
      });
      useSceneStore.setState({ objects: [obj], assets: [asset] });

      const videosBeforeLoad = mock.videos.length;
      await loadReadyVideoAsset(asset);
      assert.equal(mock.videos.length, videosBeforeLoad + 1, `${item.label}：本子路径应新建 1 个独立 mock video`);
      const video = mock.videos[mock.videos.length - 1];
      const state = mock.stateOf(video);
      if (item.configure) item.configure(state);
      assert.ok(
        item.expectedAttempts === 0 || Math.abs(video.currentTime - 0.5) > 1e-3,
        `${item.label}：前置自检当前位置不在目标时间，不会走快速返回`,
      );

      const writesBefore = state.writes;
      const baselineSeekedCount = listenerCount(video, 'seeked');
      const baselineErrorCount = listenerCount(video, 'error');
      const monitor = monitorExportResources(video);
      try {
        const p = seekVideosForExport(0.5, item.timeoutMs);
        if (item.onStarted) item.onStarted({ asset, video });

        if (item.outcome === 'resolve') {
          await withTimeout(p, 1500, item.label);
        } else {
          await assert.rejects(withTimeout(p, 1500, item.label), (err) => {
            assert.ok(err instanceof Error, `${item.label}：reject 应为 Error`);
            assert.ok(err.message.includes(asset.name), `${item.label}：错误信息应含素材名，实际 ${err.message}`);
            assert.ok(err.message.includes(item.rejectKeyword), `${item.label}：错误信息应含「${item.rejectKeyword}」，实际 ${err.message}`);
            return true;
          });
        }

        assert.equal(
          state.writes - writesBefore,
          item.expectedAttempts,
          `${item.label}：seek 尝试次数应为 ${item.expectedAttempts}，实际 ${state.writes - writesBefore}`,
        );
        assert.equal(
          monitor.addedSeeked.size,
          item.expectedRegistrations ?? 0,
          `${item.label}：注册的临时 seeked 监听器数量`,
        );
        assert.equal(
          monitor.addedError.size,
          item.expectedRegistrations ?? 0,
          `${item.label}：注册的临时 error 监听器数量`,
        );

        monitor.assertClean(item.label, { expectSeekRegistered: item.expectSeekRegistered ?? true });
        if (item.afterEvicted) {
          assert.equal(listenerCount(video, 'seeked'), 0, `${item.label}：驱逐后旧 video seeked 监听器总数归零`);
          assert.equal(listenerCount(video, 'error'), 0, `${item.label}：驱逐后旧 video error 监听器总数归零`);
        } else {
          assert.equal(listenerCount(video, 'seeked'), baselineSeekedCount, `${item.label}：seeked 监听器恢复到导出前基线（仅运行期常驻监听）`);
          assert.equal(listenerCount(video, 'error'), baselineErrorCount, `${item.label}：error 监听器恢复到导出前基线（临时监听归零）`);
          assert.equal(listenerCount(video, 'error'), 0, `${item.label}：ready 视频 error 临时监听器计数必须为 0`);
        }
      } finally {
        monitor.restore();
      }
      disposeMediaCache();
    }
  });
});
