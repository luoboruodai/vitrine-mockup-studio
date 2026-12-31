/**
 * 影棚与预览修复回归护栏：
 *  1. 有可见主产品时替换 set-* 陈设不得改动相机或重置 autoFrame（终审 P1-1）
 *  2. 切换主产品仍应重新构图
 *  3. StageRig 透明导出必须按格式门控，MP4/JPEG 不得隐藏影棚背景（终审 P1-2）
 *  4. 选中角标必须使用独立渲染层 STAGE_LAYER_CUE，避免烘进接触阴影残留鬼影
 *  5. 注册表全部型号在 16:9 与 9:16 下 frameForModel 均返回有限且非零的机位
 *  6. 环境作背景生效守卫（1.3.0 ①）：envAsBackground 时不渲染 BackdropDome，HdriEnvironment 把 background 与 backgroundBlurriness 落到场景
 *  7. 45 款注册与取景守卫（1.3.0 ⑤）：4 款新样机存在、focusDistance > 0、槽位 id 唯一且 16:9 / 9:16 机位有限
 *  8. 预设完整性守卫（1.3.0 ⑥）：官方预设 ≥ 12，对象 media 键均属于对应模型 def.slots
 *  9. 环境缩略图守卫（1.4.0）：HDRI_ORDER 每个预设都有纯 CSS 光影缩略图样式映射，无遗漏且互不相同
 * 10. K3.1 终审 P1 取景回归：复古一体机与棉纸文件夹默认/极值参数在 16:9 与 9:16 下真实顶点 NDC ≤ 1
 * 11. P0 镜面反射守卫：全部 reflective 官方预设反射参数完整有限；ReflectorMaterialClass 无参构造后走 setter；
 *     StageRig 不存在对可能为 undefined 的 uniform 直接取 .value 的写法；错误边界重试强制重挂载子树
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { createServer } from 'vite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

/** 剥离注释但保留字符串与模板文本、保持换行行号，避免 URL 或注释里的示例代码干扰断言 */
function stripComments(src) {
  const stack = [{ type: 'code', braces: 0, fromTemplate: false }];
  const top = () => stack[stack.length - 1];
  let out = '';
  let i = 0;
  let prevChar = '';

  const regexAllowedAfter = (ch, pos) => {
    if (!ch) return true;
    if ('([{,=:!&|?+-*~%^<>;'.includes(ch)) return true;
    const word = /([A-Za-z_$][\w$]*)\s*$/.exec(src.slice(Math.max(0, pos - 24), pos));
    return Boolean(
      word &&
        ['return', 'throw', 'case', 'typeof', 'void', 'delete', 'in', 'of', 'new', 'yield', 'await', 'else', 'do'].includes(
          word[1],
        ),
    );
  };

  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1];
    const f = top();

    if (f.type === 'line') {
      if (c === '\n') {
        stack.pop();
        out += '\n';
        prevChar = '';
      }
      i += 1;
      continue;
    }
    if (f.type === 'block') {
      if (c === '*' && n === '/') {
        stack.pop();
        out += ' ';
        i += 2;
        continue;
      }
      if (c === '\n') out += '\n';
      i += 1;
      continue;
    }
    if (f.type === 'single' || f.type === 'double') {
      out += c;
      if (c === '\\' && i + 1 < src.length) {
        out += src[i + 1];
        i += 2;
        continue;
      }
      if ((f.type === 'single' && c === "'") || (f.type === 'double' && c === '"')) {
        stack.pop();
        prevChar = c;
      }
      i += 1;
      continue;
    }
    if (f.type === 'template') {
      if (c === '\\' && i + 1 < src.length) {
        out += c + n;
        i += 2;
        continue;
      }
      if (c === '`') {
        stack.pop();
        out += c;
        prevChar = '`';
        i += 1;
        continue;
      }
      if (c === '$' && n === '{') {
        out += '${';
        stack.push({ type: 'code', braces: 0, fromTemplate: true });
        prevChar = '{';
        i += 2;
        continue;
      }
      out += c;
      i += 1;
      continue;
    }
    if (f.type === 'regex') {
      out += c;
      if (c === '\\' && i + 1 < src.length) {
        out += src[i + 1];
        i += 2;
        continue;
      }
      if (c === '[') f.inClass = true;
      else if (c === ']') f.inClass = false;
      else if (c === '/' && !f.inClass) {
        stack.pop();
        prevChar = '/';
      }
      i += 1;
      continue;
    }

    if (c === '/' && n === '/') {
      stack.push({ type: 'line' });
      out += ' ';
      i += 2;
      continue;
    }
    if (c === '/' && n === '*') {
      stack.push({ type: 'block' });
      out += ' ';
      i += 2;
      continue;
    }
    if (c === "'") {
      stack.push({ type: 'single' });
      out += c;
      prevChar = c;
      i += 1;
      continue;
    }
    if (c === '"') {
      stack.push({ type: 'double' });
      out += c;
      prevChar = c;
      i += 1;
      continue;
    }
    if (c === '`') {
      stack.push({ type: 'template' });
      out += c;
      prevChar = c;
      i += 1;
      continue;
    }
    if (c === '/' && regexAllowedAfter(prevChar, i)) {
      stack.push({ type: 'regex', inClass: false });
      out += c;
      prevChar = c;
      i += 1;
      continue;
    }
    if (c === '{') f.braces += 1;
    else if (c === '}') {
      if (f.fromTemplate && f.braces === 0) {
        stack.pop();
        out += c;
        prevChar = '}';
        i += 1;
        continue;
      }
      if (f.braces > 0) f.braces -= 1;
    }
    out += c;
    if (!/\s/.test(c)) prevChar = c;
    i += 1;
  }
  return out;
}

/** 扫描 JSX 开标签（尊重引号与 {} 深度，不被属性里的 => 或模板字符串误导） */
function scanJsxOpenTag(code, start, tagName) {
  if (!code.startsWith(`<${tagName}`, start)) return null;
  const afterName = start + 1 + tagName.length;
  if (afterName < code.length && !/[\s/>]/.test(code[afterName])) return null;
  let depth = 0;
  let quote = null;
  for (let i = afterName; i < code.length; i++) {
    const ch = code[i];
    if (quote) {
      if (ch === '\\') {
        i += 1;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      continue;
    }
    if (ch === '{') depth += 1;
    else if (ch === '}') depth = Math.max(0, depth - 1);
    else if (ch === '>' && depth === 0) {
      return {
        start,
        end: i + 1,
        openTag: code.slice(start, i + 1),
        selfClosing: code.slice(start, i).trimEnd().endsWith('/'),
      };
    }
  }
  return null;
}

/** 找出指定 JSX 标签的所有元素（含自闭合），返回开标签文本与子树内部文本 */
function findJsxElements(code, tagName) {
  const results = [];
  const esc = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const openRe = new RegExp(`<${esc}(?=[\\s/>])`, 'g');
  let m;
  while ((m = openRe.exec(code))) {
    const open = scanJsxOpenTag(code, m.index, tagName);
    if (!open) continue;
    openRe.lastIndex = open.end;
    if (open.selfClosing) {
      results.push({ start: open.start, end: open.end, openTag: open.openTag, inner: '' });
      continue;
    }
    const closeRe = new RegExp(`<${esc}(?=[\\s/>])|<\\/${esc}\\s*>`, 'g');
    closeRe.lastIndex = open.end;
    let level = 1;
    let innerEnd = -1;
    let end = -1;
    let cm;
    while ((cm = closeRe.exec(code))) {
      if (cm[0].startsWith('</')) {
        level -= 1;
        if (level === 0) {
          innerEnd = cm.index;
          end = closeRe.lastIndex;
          break;
        }
      } else {
        const nested = scanJsxOpenTag(code, cm.index, tagName);
        if (!nested) continue;
        closeRe.lastIndex = nested.end;
        if (!nested.selfClosing) level += 1;
      }
    }
    if (innerEnd !== -1) {
      results.push({ start: open.start, end, openTag: open.openTag, inner: code.slice(open.end, innerEnd) });
    }
  }
  return results;
}

function isTopLevelInTag(openTag, pos) {
  let depth = 0;
  let quote = null;
  for (let i = 0; i < pos; i++) {
    const ch = openTag[i];
    if (quote) {
      if (ch === '\\') {
        i += 1;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      continue;
    }
    if (ch === '{') depth += 1;
    else if (ch === '}') depth = Math.max(0, depth - 1);
  }
  return depth === 0 && !quote;
}

function readPropValue(text, start) {
  let i = start;
  while (i < text.length && /\s/.test(text[i])) i += 1;
  if (i >= text.length) return null;
  const ch = text[i];
  if (ch === '{') {
    let depth = 0;
    let quote = null;
    for (let j = i; j < text.length; j++) {
      const c = text[j];
      if (quote) {
        if (c === '\\') {
          j += 1;
          continue;
        }
        if (c === quote) quote = null;
        continue;
      }
      if (c === "'" || c === '"' || c === '`') {
        quote = c;
        continue;
      }
      if (c === '{') depth += 1;
      else if (c === '}') {
        depth -= 1;
        if (depth === 0) return text.slice(i + 1, j).trim();
      }
    }
    return null;
  }
  if (ch === '"' || ch === "'" || ch === '`') {
    for (let j = i + 1; j < text.length; j++) {
      if (text[j] === '\\') {
        j += 1;
        continue;
      }
      if (text[j] === ch) return text.slice(i, j + 1);
    }
  }
  return null;
}

/** 读取开标签上某个顶层 prop 的值表达式（`a={expr}` 返回 expr，`a="s"` 返回 "s"） */
function getPropExpr(openTag, propName) {
  const re = new RegExp(`(?<![\\w$.])${propName}\\s*=\\s*`, 'g');
  for (const m of openTag.matchAll(re)) {
    if (!isTopLevelInTag(openTag, m.index)) continue;
    return readPropValue(openTag, m.index + m[0].length);
  }
  return null;
}

/** 提取 `const|let <name> = ...;` 的初始化器（到深度为 0 的分号为止，不串到下一个语句） */
function extractVarInitializer(code, name) {
  if (!/^[A-Za-z_$][\w$]*$/.test(name)) return '';
  const re = new RegExp(`\\b(?:const|let)\\s+${name}(?![\\w$])`, 'g');
  for (const m of code.matchAll(re)) {
    const afterDecl = m.index + m[0].length;
    const eq = code.indexOf('=', afterDecl);
    if (eq === -1 || eq - afterDecl > 160) continue;
    const between = code.slice(afterDecl, eq);
    if (between.includes(';') || between.includes('=>') || code[eq + 1] === '>') continue;
    const valueStart = eq + 1;
    let depth = 0;
    let quote = null;
    for (let i = valueStart; i < code.length; i++) {
      const ch = code[i];
      if (quote) {
        if (ch === '\\') {
          i += 1;
          continue;
        }
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === "'" || ch === '"' || ch === '`') {
        quote = ch;
        continue;
      }
      if (ch === '(' || ch === '[' || ch === '{') depth += 1;
      else if (ch === ')' || ch === ']' || ch === '}') {
        if (depth === 0) return code.slice(valueStart, i).trim();
        depth -= 1;
      } else if (ch === ';' && depth === 0) {
        return code.slice(valueStart, i).trim();
      }
    }
    return code.slice(valueStart).trim();
  }
  return '';
}

const TRACE_IGNORED = new Set([
  'THREE', 'Math', 'MathUtils', 'Number', 'String', 'Boolean', 'Array', 'Object',
  'true', 'false', 'null', 'undefined', 'return', 'const', 'let', 'if', 'else',
  'clamp', 'toFixed', 'min', 'max', 'isFinite',
]);

/** 沿局部变量初始化器做多跳数据流追踪，确认 props 表达式真实引用了上游开关与数值 */
function traceLocalInitializers(code, expr, maxVars = 12) {
  const chunks = [expr];
  const queue = (expr.match(/\b[A-Za-z_$][\w$]*\b/g) ?? []).slice();
  const seen = new Set();
  while (queue.length > 0 && seen.size < maxVars) {
    const name = queue.shift();
    if (!name || seen.has(name) || TRACE_IGNORED.has(name)) continue;
    seen.add(name);
    const init = extractVarInitializer(code, name);
    if (init) {
      chunks.push(init);
      queue.push(...(init.match(/\b[A-Za-z_$][\w$]*\b/g) ?? []));
    }
  }
  return chunks.join('\n');
}

/**
 * 校验 StageR 中每个 <BackdropDome> 的渲染条件在 envAsBackground 为真时必定不成立。
 * 支持直接 `!envAsBackground && (...)` 与间接 `domeMode !== null && (...)`（且 domeMode 在 envAsBackground 时返回 null）。
 */
function isDomeGuardedAgainstEnv(code) {
  const domes = findJsxElements(code, 'BackdropDome');
  if (domes.length === 0) return { ok: false, reason: '未找到 <BackdropDome>，非环境作背景时背景球仍需保留' };
  for (const d of domes) {
    const before = code.slice(Math.max(0, d.start - 600), d.start);
    const gm =
      /\{\s*([^{}]{1,240}?)\s*&&\s*\(\s*$/.exec(before) ??
      /\{\s*([^{}]{1,240}?)\s*\?\s*\(\s*$/.exec(before) ??
      /\{\s*([^{}]{1,240}?)\s*&&\s*$/.exec(before);
    const cond = gm ? (gm[1] ?? '').trim() : '';
    if (!cond) {
      return { ok: false, reason: '存在未被条件表达式包裹的 <BackdropDome>，envAsBackground 时仍可能叠在环境背景上' };
    }
    if (/(?<!!)!\s*envAsBackground\b/.test(cond) || /\benvAsBackground\s*===\s*false\b/.test(cond)) {
      continue;
    }
    const ids = (cond.match(/\b[A-Za-z_$][\w$]*\b/g) ?? []).filter(
      (w) => !['null', 'true', 'false', 'undefined', 'typeof'].includes(w),
    );
    const traced = ids.some((id) => {
      const init = extractVarInitializer(code, id);
      if (!init || !/\benvAsBackground\b/.test(init)) return false;
      return (
        /\bif\s*\([^;]{0,200}?\benvAsBackground\b[^;]{0,200}?\)\s*return\s+(?:null|false)\b/.test(init) ||
        /\benvAsBackground\s*\?\s*(?:null|false)\s*:/.test(init) ||
        /(?<!!)!\s*envAsBackground\s*&&/.test(init)
      );
    });
    if (!traced) {
      return { ok: false, reason: `<BackdropDome> 的渲染条件「${cond}」未在 envAsBackground 时关闭` };
    }
  }
  return { ok: true, reason: '' };
}

let server;
let storeMod;
let registry;
let framing;
let presetsMod;
let retroFolderMod;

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
  presetsMod = await server.ssrLoadModule('/src/presets/index.ts');
  retroFolderMod = await server.ssrLoadModule('/src/three/collections/retroAndFolder.ts');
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
  assert.ok(models.length >= 45, `注册型号应不少于 45（实际 ${models.length}）`);
  assert.equal(new Set(models.map((m) => m.id)).size, models.length, 'ALL_MODELS 存在重复 modelId');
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

test('① 环境作背景生效守卫扫描器自检：能识别背景球门控与注释干扰', () => {
  const goodIndirect = [
    'const domeMode = useMemo(() => {',
    '  if (transparent || envAsBackground) return null;',
    '  return 1;',
    '}, [transparent, envAsBackground]);',
    'const view = <group>',
    '  {domeMode !== null && (',
    '    <BackdropDome backdrop={backdrop} />',
    '  )}',
    '</group>;',
  ].join('\n');
  assert.equal(isDomeGuardedAgainstEnv(stripComments(goodIndirect)).ok, true);

  const goodDirect = '{!envAsBackground && !transparent && (<BackdropDome backdrop={backdrop} />)}';
  assert.equal(isDomeGuardedAgainstEnv(goodDirect).ok, true);

  const onlyTransparent = [
    "const transparent = backdrop.mode === 'transparent';",
    'const envAsBackground = environment.showAsBackground && !transparent;',
    '{!transparent && (<BackdropDome backdrop={backdrop} />)}',
  ].join('\n');
  assert.equal(isDomeGuardedAgainstEnv(onlyTransparent).ok, false, '只按 transparent 隐藏背景球不能放过 envAsBackground');

  const fakeDomeMode = [
    'const domeMode = 1;',
    '{domeMode !== null && (<BackdropDome backdrop={backdrop} />)}',
  ].join('\n');
  assert.equal(isDomeGuardedAgainstEnv(fakeDomeMode).ok, false);

  assert.equal(isDomeGuardedAgainstEnv('const x = <BackdropDome backdrop={backdrop} />;').ok, false);

  // 注释里的假门控不得让扫描器误判通过，字符串里的 URL（含 //）不得截断后续代码
  const commentedGuard = [
    '// { !envAsBackground && (<BackdropDome />) }',
    '/* if (envAsBackground) return null; */',
    'const url = "https://example.com/a//b";',
    '{!transparent && (<BackdropDome />)}',
  ].join('\n');
  const stripped = stripComments(commentedGuard);
  assert.ok(stripped.includes('https://example.com/a//b'), 'stripComments 不得截断字符串中的 //');
  assert.ok(!stripped.includes('if (envAsBackground) return null'), 'stripComments 必须剥掉块注释');
  assert.equal(isDomeGuardedAgainstEnv(stripped).ok, false);
});

test('① 环境作背景生效：envAsBackground 时不渲染 BackdropDome，HdriEnvironment 收到 background 与 backgroundBlurriness', () => {
  const rig = stripComments(read('src/three/stage/StageRig.tsx'));
  const hdri = stripComments(read('src/three/stage/HdriEnvironment.tsx'));

  // 1) 源码契约：envAsBackground 由环境 showAsBackground 派生
  assert.match(
    rig,
    /\benvAsBackground\s*=\s*[^;]{0,160}\bshowAsBackground\b/,
    'StageRig 中 envAsBackground 必须由 environment.showAsBackground 派生',
  );

  // 2) envAsBackground 为真时不得渲染 BackdropDome（避免原灰渐变球盖住 HDRI 背景）
  const domeCheck = isDomeGuardedAgainstEnv(rig);
  assert.ok(domeCheck.ok, `StageRig 的 BackdropDome 未按 envAsBackground 关闭：${domeCheck.reason}`);

  // 3) StageRig → HdriEnvironment：传入 background 与背景模糊值（兼容 prop 名 backgroundBlur / backgroundBlurriness）
  const hdriTags = findJsxElements(rig, 'HdriEnvironment');
  assert.ok(hdriTags.length > 0, 'StageRig 必须渲染 <HdriEnvironment>');
  const hdriTag = hdriTags[0].openTag;
  const bgProp = getPropExpr(hdriTag, 'background');
  assert.ok(bgProp, 'StageRig 的 <HdriEnvironment> 必须显式传入 background prop');
  assert.match(
    bgProp,
    /\benvAsBackground\b|\bshowAsBackground\b/,
    `<HdriEnvironment background={...}> 必须绑定 envAsBackground/showAsBackground（实际 ${bgProp}）`,
  );
  const blurPropOnHdri =
    getPropExpr(hdriTag, 'backgroundBlurriness') ?? getPropExpr(hdriTag, 'backgroundBlur');
  assert.ok(
    blurPropOnHdri && blurPropOnHdri.trim() !== '0' && blurPropOnHdri.trim() !== 'false',
    '<HdriEnvironment> 必须传入动态背景模糊参数 backgroundBlurriness（或 backgroundBlur），不能写死 0/false',
  );

  // 4) HdriEnvironment → drei <Environment> 与 three scene：background 与 backgroundBlurriness 真正生效
  const envTags = findJsxElements(hdri, 'Environment');
  assert.ok(envTags.length > 0, 'HdriEnvironment.tsx 必须渲染 <Environment>');
  const envTag = envTags[0].openTag;

  const envBg = getPropExpr(envTag, 'background');
  assert.ok(
    envBg && envBg.trim() !== 'false' && /\bbackground\b/.test(envBg),
    `<Environment> 的 background 必须绑定 background 开关（实际 ${envBg}）`,
  );

  const envBlur = getPropExpr(envTag, 'backgroundBlurriness');
  assert.ok(
    envBlur && envBlur.trim() !== '0' && envBlur.trim() !== 'false',
    `<Environment> 必须传入非零常量绑定的 backgroundBlurriness={...}（实际 ${envBlur}）`,
  );
  const blurTrace = traceLocalInitializers(hdri, envBlur);
  assert.match(
    blurTrace,
    /\bbackgroundBlur\b|\bbackgroundBlurriness\b/,
    'HdriEnvironment 的 backgroundBlurriness 必须来自背景模糊入参而非写死常量',
  );
  assert.match(
    hdri,
    /scene\.backgroundBlurriness\s*=\s*[^;]+|backgroundBlurriness\s*=\s*\{[^}]+\}/,
    'HdriEnvironment 必须通过 scene.backgroundBlurriness 或 <Environment backgroundBlurriness> 应用背景模糊',
  );
});

test('⑤ 注册表与取景守卫：总数 ≥ 45，4 款新样机齐全、focusDistance > 0、槽位 id 唯一且横竖取景有限', () => {
  const models = registry.ALL_MODELS;
  assert.ok(Array.isArray(models) && models.length >= 45, `ALL_MODELS 总数应 ≥ 45（实际 ${models?.length}）`);
  assert.equal(new Set(models.map((m) => m.id)).size, models.length, 'ALL_MODELS 的 modelId 不得重复');

  const requiredIds = [
    'pack-perfume-bottle',
    'pack-shopping-bag',
    'print-magazine-cover',
    'print-table-tent',
  ];
  const baseCamera = {
    focalLength: 50,
    position: [0, 18, 62],
    target: [0, 10, 0],
    dofEnabled: false,
    focusDistance: 62,
    aperture: 2.8,
    bokehScale: 2.5,
    autoRotateSpeed: 0,
  };

  for (const id of requiredIds) {
    const def = registry.getModel(id);
    assert.ok(def, `getModel('${id}') 应存在`);
    assert.ok(models.some((m) => m.id === id), `ALL_MODELS 必须包含新样机 ${id}`);
    assert.ok(
      Number.isFinite(def.focusDistance) && def.focusDistance > 0,
      `${id} 的 focusDistance 必须是 > 0 的有限数（实际 ${def.focusDistance}）`,
    );
    assert.ok(Array.isArray(def.slots), `${id} 的 slots 必须是数组`);
    const slotIds = def.slots.map((s) => s.id);
    for (const sid of slotIds) {
      assert.ok(typeof sid === 'string' && sid.length > 0, `${id} 存在空槽位 id`);
    }
    assert.equal(new Set(slotIds).size, slotIds.length, `${id} 的槽位 id 必须唯一（实际 ${slotIds.join(', ')}）`);

    const obj = {
      id: `guard_${id}`,
      modelId: def.id,
      name: def.nameZh ?? def.name ?? id,
      transform: structuredClone(def.defaultTransform),
      params: registry.defaultParamsFor(def),
      media: {},
      visible: true,
      locked: false,
    };
    for (const aspect of [16 / 9, 9 / 16]) {
      const cam = framing.frameForModel(obj, baseCamera, aspect);
      assert.ok(cam && typeof cam === 'object', `${id} @ ${aspect} frameForModel 必须返回机位对象`);
      assert.ok(Array.isArray(cam.position) && cam.position.length === 3, `${id} position 应为三元组`);
      assert.ok(Array.isArray(cam.target) && cam.target.length === 3, `${id} target 应为三元组`);
      for (const v of [...cam.position, ...cam.target, cam.focusDistance]) {
        assert.ok(Number.isFinite(v), `${id} @ ${aspect.toFixed(3)} 机位出现非有限值：${JSON.stringify(cam)}`);
      }
      const dist = Math.hypot(
        cam.position[0] - cam.target[0],
        cam.position[1] - cam.target[1],
        cam.position[2] - cam.target[2],
      );
      assert.ok(dist > 0.5, `${id} @ ${aspect.toFixed(3)} 机位距离异常：${dist}`);
    }
  }
});

test('⑥ 预设完整性守卫：官方预设 ≥ 12，每套对象的 media 键都存在于对应模型 def.slots', () => {
  const list = presetsMod.OFFICIAL_PRESETS;
  assert.ok(Array.isArray(list), 'OFFICIAL_PRESETS 必须是数组');
  assert.ok(list.length >= 12, `官方预设总数应 ≥ 12（实际 ${list.length}）`);
  assert.equal(new Set(list.map((p) => p.id)).size, list.length, '官方预设 id 不得重复');

  for (const preset of list) {
    const objects = preset?.snapshot?.objects;
    assert.ok(Array.isArray(objects), `${preset?.id ?? '(无 id)'} 缺少 snapshot.objects 数组`);
    for (const obj of objects) {
      const def = registry.getModel(obj.modelId);
      assert.ok(def, `预设 ${preset.id} 的对象 ${obj.id ?? '?'} 引用了未注册模型 ${obj.modelId}`);
      assert.ok(
        obj.media && typeof obj.media === 'object' && !Array.isArray(obj.media),
        `预设 ${preset.id} 的对象 ${obj.id ?? obj.modelId} 的 media 必须是对象`,
      );
      const slotIds = new Set(def.slots.map((s) => s.id));
      for (const mediaKey of Object.keys(obj.media)) {
        assert.ok(
          slotIds.has(mediaKey),
          `预设 ${preset.id} 的模型 ${obj.modelId} 在 media 中使用了不存在的槽位键「${mediaKey}」（合法槽位：${[...slotIds].join(', ') || '无'}）`,
        );
      }
    }
  }
});

/** 找出 `...uniforms.foo.value` / `uniforms['foo'].value` / `uniforms.foo?.value` 等直接解引用写法 */
function findUnsafeUniformValueAccesses(code) {
  const re =
    /(?:\.uniforms|(?<![\w$.])uniforms)\s*(?:\?\.|\.)\s*[A-Za-z_$][\w$]*\s*(?:\?\.|\.)\s*value\b|(?:\.uniforms|(?<![\w$.])uniforms)\s*\[\s*['"][^'"]+['"]\s*\]\s*(?:\?\.|\.)\s*value\b/g;
  return code.match(re) ?? [];
}

test('P0 镜面反射预设与 uniform 安全守卫：reflective 参数完整有限，StageRig 无裸取 .value 写法', () => {
  const list = presetsMod.OFFICIAL_PRESETS;
  assert.ok(Array.isArray(list) && list.length > 0, 'OFFICIAL_PRESETS 必须是非空数组');
  const reflectivePresets = list.filter((p) => p?.snapshot?.stage?.floor === 'reflective');
  assert.ok(
    reflectivePresets.length > 0,
    '官方预设中必须至少有一套 floor: reflective 预设覆盖镜面反射路径（禁止空遍历假通过）',
  );

  for (const preset of reflectivePresets) {
    const stage = preset.snapshot.stage;
    const label = `${preset.nameZh ?? preset.name ?? preset.id} (${preset.id})`;
    for (const key of [
      'floorY',
      'shadowOpacity',
      'shadowBlur',
      'reflectionStrength',
      'reflectionRoughness',
    ]) {
      assert.ok(
        typeof stage[key] === 'number' && Number.isFinite(stage[key]),
        `镜面预设「${label}」stage.${key} 必须是有限数值（实际 ${String(stage[key])}）`,
      );
    }
    for (const key of ['shadowOpacity', 'reflectionStrength', 'reflectionRoughness']) {
      assert.ok(
        stage[key] >= 0 && stage[key] <= 1,
        `镜面预设「${label}」stage.${key} 必须在 [0,1] 内（实际 ${stage[key]}）`,
      );
    }
    assert.ok(stage.shadowBlur >= 0, `镜面预设「${label}」stage.shadowBlur 不得为负`);
    assert.ok(
      typeof stage.floorColor === 'string' && /^#[0-9a-f]{6}$/i.test(stage.floorColor),
      `镜面预设「${label}」floorColor 必须是合法 #rrggbb 色值（实际 ${String(stage.floorColor)}）`,
    );

    // 与 StageRig 传给 ManagedReflectorMaterial 的派生参数公式保持一致，验证最终 uniform 值有限
    const reflStrength = Math.min(1, Math.max(0, stage.reflectionStrength));
    const reflRough = Math.min(1, Math.max(0, stage.reflectionRoughness));
    const derivedUniforms = {
      mixBlur: 0.6 + reflRough * 1.2,
      mirror: Math.min(1, reflStrength * 1.3),
      roughness: Math.max(0.04, reflRough * 0.85),
    };
    for (const [name, value] of Object.entries(derivedUniforms)) {
      assert.ok(
        Number.isFinite(value),
        `镜面预设「${label}」派生反射 uniform ${name} 非有限值（${value}）`,
      );
    }
  }

  const rig = stripComments(read('src/three/stage/StageRig.tsx'));
  assert.deepEqual(
    findUnsafeUniformValueAccesses(rig),
    [],
    'StageRig 不得对可能为 undefined 的 uniform 直接取 .value（须用 setShaderUniformValue 或材质 setter）',
  );

  // 扫描器自检：裸取点值/下标值必须被抓出，安全 helper 与先判空再写 slot.value 不得误报
  assert.equal(
    findUnsafeUniformValueAccesses('mat.uniforms.mirror.value = 1; shader.uniforms["tDiffuse"].value = tex; uniforms.h.value = 2;').length,
    3,
    '裸取 uniform.value 扫描器必须命中 3 种写法',
  );
  assert.deepEqual(
    findUnsafeUniformValueAccesses(
      "setShaderUniformValue(mat, 'h', 2); const slot = uniforms[name]; if (slot) slot.value = 2; mat.mirror = v;",
    ),
    [],
    '安全 uniform 写法不得被误判',
  );

  // 根因守卫：drei MeshReflectorMaterial 构造器 super(parameters) 早于 _mirror 等字段初始化，
  // 严禁向构造器传 reflector 参数；必须无参 new 后通过 setter 绑定纹理矩阵与各 uniform。
  const ctorCalls = [...rig.matchAll(/new\s+ReflectorMaterialClass\s*\(([^()]*)\)/g)];
  assert.ok(ctorCalls.length > 0, 'ManagedReflectorMaterial 必须创建 ReflectorMaterialClass');
  for (const call of ctorCalls) {
    assert.equal(
      call[1].trim(),
      '',
      `ReflectorMaterialClass 必须无参构造（drei super(parameters) 会在 _mirror 初始化前触发 getter 读 .value），实际传入：${call[1]}`,
    );
  }
  for (const binding of [
    /material\.mirror\s*=/,
    /material\.mixStrength\s*=/,
    /material\.tDiffuse\s*=\s*fbo1\.texture/,
    /material\.tDiffuseBlur\s*=\s*fbo2\.texture/,
    /material\.textureMatrix\s*=\s*textureMatrix/,
  ]) {
    assert.match(rig, binding, `ManagedReflectorMaterial 缺少构造后 setter 绑定：${binding}`);
  }

  // 重试可靠性：递增 retryNonce 并以其为 key 重挂子树，捕获失败仍保留记录直至真实成功
  const boundary = stripComments(read('src/three/ModelErrorBoundary.tsx'));
  assert.match(boundary, /retryNonce:\s*prev\.retryNonce\s*\+\s*1/, 'handleRetry 必须递增 retryNonce');
  assert.match(
    boundary,
    /key=\{this\.state\.retryNonce\}/,
    '重试必须以 retryNonce 为 key 强制重新挂载子树，确保真正重试',
  );
  assert.match(boundary, /retryAllModelErrors/, '必须保留 toast「重试」入口 retryAllModelErrors');
});

/** 在 CSS 中按完整选择器精确查找规则体（支持逗号分组选择器，忽略注释） */
function findCssRuleBody(css, selector) {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = m[1].split(',').map((s) => s.trim());
    if (selectors.includes(selector)) return m[2].trim();
  }
  return null;
}

/** 校验每个环境预设都有纯 CSS 缩略图样式与受光球体渐变，返回问题列表（空数组 = 通过） */
function findThumbGuardIssues(order, mapping, css) {
  const issues = [];
  const orderSet = new Set(order);
  for (const id of order) {
    const cls = mapping.get(id);
    if (typeof cls !== 'string' || !cls.trim()) {
      issues.push(`${id} 缺少缩略图样式映射`);
      continue;
    }
    const body = findCssRuleBody(css, `.${cls}`);
    if (!body) {
      issues.push(`${id} 缺少 CSS 规则 .${cls}`);
      continue;
    }
    if (!/gradient\s*\(/.test(body)) issues.push(`${id} 的 .${cls} 未使用 CSS 渐变`);
    if (/url\s*\(/i.test(body)) issues.push(`${id} 的 .${cls} 不得引入外部图片资源`);
    const sphere = findCssRuleBody(css, `.${cls}::before`);
    if (!sphere || !/gradient\s*\(/.test(sphere)) {
      issues.push(`${id} 的 .${cls}::before 缺少体现主光方向的球体明暗渐变`);
    }
  }
  for (const [id] of mapping) {
    if (!orderSet.has(id)) issues.push(`缩略图映射包含 HDRI_ORDER 之外的未知预设 ${id}`);
  }
  return issues;
}

test('⑧ 环境预设光影缩略图守卫：每个 HDRI_ORDER 预设都有纯 CSS 缩略图样式映射，无遗漏且互不相同', () => {
  const constantsCode = stripComments(read('src/ui/panels/constants.ts'));
  const orderInit = extractVarInitializer(constantsCode, 'HDRI_ORDER');
  const hdriOrder = [...orderInit.matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]);
  assert.ok(hdriOrder.length >= 8, `HDRI_ORDER 应包含环境预设（实际 ${hdriOrder.length} 个）`);
  assert.equal(new Set(hdriOrder).size, hdriOrder.length, 'HDRI_ORDER 不得包含重复预设 id');

  const sceneCode = stripComments(read('src/ui/panels/inspector/SceneTab.tsx'));
  assert.match(
    sceneCode,
    /HDRI_THUMB_CLASS\s*:\s*Record<\s*HdriPresetId\s*,\s*string\s*>/,
    'SceneTab.tsx 须以 Record<HdriPresetId, string> 定义 HDRI_THUMB_CLASS 缩略图映射',
  );
  const mapInit = extractVarInitializer(sceneCode, 'HDRI_THUMB_CLASS');
  assert.ok(mapInit.startsWith('{'), 'HDRI_THUMB_CLASS 必须是对象字面量');
  assert.match(
    sceneCode,
    /af-env-thumb\s+\$\{HDRI_THUMB_CLASS\[h\.id\]/,
    '环境预设按钮必须渲染 HDRI_THUMB_CLASS[h.id] 对应的缩略图类',
  );

  const mapping = new Map();
  for (const m of mapInit.matchAll(/['"]([^'"]+)['"]\s*:\s*['"]([^'"]+)['"]/g)) {
    mapping.set(m[1], m[2]);
  }

  const css = read('src/styles/panels.css');
  assert.deepEqual(findThumbGuardIssues(hdriOrder, mapping, css), [], '存在环境预设缺少纯 CSS 光影缩略图');

  // 每个预设的背景光影必须互不相同，杜绝多个浅色环境共用近似色块
  const backgrounds = hdriOrder.map((id) => findCssRuleBody(css, `.${mapping.get(id)}`));
  assert.equal(new Set(backgrounds).size, hdriOrder.length, 'HDRI_ORDER 各预设的缩略图背景渐变必须互不重复');

  // 选中态：实色强调描边 + 缩略图右上角对勾角标
  const selectedBody = findCssRuleBody(css, '.af-card.af-env-card.af-card--selected');
  assert.ok(selectedBody && /border-color:\s*var\(--af-accent\)/.test(selectedBody), '选中态必须有清晰的强调色描边');
  assert.ok(findCssRuleBody(css, '.af-env-thumb__check'), '选中态必须有固定位置的选中角标样式');

  // 扫描器自检：漏掉任一预设、引入图片或塞入未知键都必须被识别
  const missingOne = new Map([...mapping.entries()].filter(([k]) => k !== hdriOrder[0]));
  assert.ok(findThumbGuardIssues(hdriOrder, missingOne, css).length > 0, '漏掉预设时扫描器必须报错');
  const withUrl = new Map(mapping);
  withUrl.set(hdriOrder[0], 'af-card');
  assert.ok(findThumbGuardIssues(hdriOrder, withUrl, css).length > 0, '映射到非缩略图规则时必须报错');
});

test('复古一体机与棉纸文件夹在默认/极值参数下 16:9 与 9:16 真实顶点 NDC ≤ 1', () => {
  const baseCamera = {
    focalLength: 50,
    position: [0, 18, 62],
    target: [0, 10, 0],
    dofEnabled: false,
    focusDistance: 62,
    aperture: 2.8,
    bokehScale: 2.5,
    autoRotateSpeed: 0,
  };
  const aspects = [
    ['16:9', 16 / 9],
    ['9:16', 9 / 16],
  ];

  const measureRealVertices = (modelId, label, params, aspect, aspectLabel) => {
    const def = registry.getModel(modelId);
    assert.ok(def, `getModel('${modelId}') 应存在`);
    const obj = {
      id: `guard_${modelId}`,
      modelId,
      name: def.nameZh ?? def.name ?? modelId,
      transform: structuredClone(def.defaultTransform),
      params: { ...registry.defaultParamsFor(def), ...params },
      media: {},
      visible: true,
      locked: false,
    };
    const camState = framing.frameForModel(obj, baseCamera, aspect);
    const camera = new THREE.PerspectiveCamera(
      framing.focalLengthToFovDegrees(camState.focalLength, aspect),
      aspect,
      0.5,
      2000,
    );
    camera.position.fromArray(camState.position);
    camera.lookAt(new THREE.Vector3().fromArray(camState.target));
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();

    const holder = new THREE.Group();
    holder.position.fromArray(obj.transform.position);
    holder.rotation.set(
      THREE.MathUtils.degToRad(obj.transform.rotation[0]),
      THREE.MathUtils.degToRad(obj.transform.rotation[1]),
      THREE.MathUtils.degToRad(obj.transform.rotation[2]),
    );
    holder.scale.fromArray(obj.transform.scale);
    holder.updateMatrixWorld(true);

    const parts =
      modelId === 'device-retro-computer'
        ? retroFolderMod.buildRetroComputerParts(obj.params)
        : retroFolderMod.buildPaperFolderParts(obj.params);
    const v = new THREE.Vector3();
    let maxAbsX = 0;
    let maxAbsY = 0;
    let outside = 0;
    let total = 0;
    try {
      for (const part of parts) {
        const pos = part.geometry.getAttribute('position');
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(holder.matrixWorld).project(camera);
          assert.ok(
            Number.isFinite(v.x) && Number.isFinite(v.y),
            `${modelId} ${JSON.stringify(params)} @ ${aspectLabel} 顶点 NDC 非有限值`,
          );
          if (Math.abs(v.x) > maxAbsX) maxAbsX = Math.abs(v.x);
          if (Math.abs(v.y) > maxAbsY) maxAbsY = Math.abs(v.y);
          if (Math.abs(v.x) > 1 || Math.abs(v.y) > 1) outside += 1;
          total += 1;
        }
      }
    } finally {
      for (const part of parts) part.geometry.dispose();
    }
    assert.ok(
      maxAbsX <= 1 && maxAbsY <= 1 && outside === 0,
      `${modelId}（${label}，参数 ${JSON.stringify(params)}）@ ${aspectLabel} 顶点出画：` +
        `max|x|=${maxAbsX.toFixed(4)}、max|y|=${maxAbsY.toFixed(4)}（出画 ${outside}/${total}）`,
    );
  };

  const retroCases = [
    ['默认参数', {}],
    ['最大宽/高/深', { width: 32, height: 38, depth: 28, screenCurve: 1.2 }],
    ['最小宽/高/深', { width: 24, height: 28, depth: 18, screenCurve: 0 }],
    ['宽深极大且高度极小', { width: 32, height: 28, depth: 28, screenCurve: 1.2 }],
  ];
  for (const [label, overrides] of retroCases) {
    for (const [aspectLabel, aspect] of aspects) {
      measureRealVertices('device-retro-computer', label, overrides, aspect, aspectLabel);
    }
  }

  const folderCases = [
    ['默认参数(64°)', {}],
    ['openAngle 0°', { openAngle: 0 }],
    ['openAngle 64°', { openAngle: 64 }],
    ['openAngle 135°', { openAngle: 135 }],
    ['0° + 最大宽高', { openAngle: 0, panelWidth: 26, height: 34, pocketDepth: 1.3, paperCurl: 1 }],
    ['64° + 最大宽高', { openAngle: 64, panelWidth: 26, height: 34, pocketDepth: 1.3, paperCurl: 1 }],
    ['135° + 最大宽高', { openAngle: 135, panelWidth: 26, height: 34, pocketDepth: 1.3, paperCurl: 1 }],
    [
      '135° + 最大宽高且无舌片',
      { openAngle: 135, panelWidth: 26, height: 34, pocketDepth: 1.3, paperCurl: 1, edgeTab: false },
    ],
  ];
  for (const [label, overrides] of folderCases) {
    for (const [aspectLabel, aspect] of aspects) {
      measureRealVertices('print-paper-folder', label, overrides, aspect, aspectLabel);
    }
  }
});
