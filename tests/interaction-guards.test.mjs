/**
 * Vitrine 1.3.0 交互与文案回归护栏（第 8 席 · 对应 .crew-vitrine-130.md 目标状态）：
 *  ② 错误边界守卫：src/three/ModelErrorBoundary.tsx 存在、含 componentDidCatch 或等价恢复逻辑，
 *     且 SceneObjects.tsx 导入并用 <ModelErrorBoundary> 包裹模型渲染。
 *  ③ 字距单位守卫：扫描 src/ui/panels/** 与 src/ui/kit/**，断言不存在 emem、pxpx、%%、°° 重复单位，
 *     且 Slider / NumberField 不同时传相同后缀的 unit 与 format（如 unit="em" + format 输出 "em" → emem）。
 *  ④ slop 文案守卫：MockupsTab.tsx 不含「点击切换当前样机」；MediaSlotCard.tsx 不再常驻渲染
 *     describeSlotAspect 的像素注释（.text / .pixels 作为 JSX 子节点输出；title/aria 悬停提示不算常驻）。
 *  ⑦ 面板信息层级守卫：MockupsTab 卡片不再渲染贴图位计数/规格副标题（可留 title）；
 *     SceneTab 在 env.showAsBackground 时用 inert 禁用并弱化背景分组、显示接管说明，关闭后恢复。
 *  ⑧ 1.4.0 顶栏与文案守卫（第 4 席）：品牌字标与项目名回顶栏左组常显、画质画幅居中组、工具导出在右组；
 *     侧栏头部直接以页签开头不再渲染品牌；PresetsTab 不含「官方」字眼。
 *
 * 注：① 环境作背景、⑤ 45 款注册与取景、⑥ 预设完整性在 tests/studio-guards.test.mjs（复用其 Vite SSR 实例）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const toPosix = (p) => p.split(path.sep).join('/');

/** 剥离注释（保留字符串与模板文本、保留换行以维持行号），避免注释里讨论 emem 或 URL 中的 // 造成误判 */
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

/** 扫描 JSX 开标签（跟踪引号与 {} 深度，不被 format 内箭头函数 => 截断） */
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

function getPropExpr(openTag, propName) {
  const re = new RegExp(`(?<![\\w$.])${propName}\\s*=\\s*`, 'g');
  for (const m of openTag.matchAll(re)) {
    if (!isTopLevelInTag(openTag, m.index)) continue;
    return readPropValue(openTag, m.index + m[0].length);
  }
  return null;
}

function literalString(expr) {
  if (expr == null) return null;
  const m = /^\s*(['"`])([^'"`]*)\1\s*$/.exec(expr);
  return m ? m[2] : null;
}

function walkUiSourceFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkUiSourceFiles(full, out);
    } else if (entry.isFile() && /\.(?:tsx?|jsx?)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

// ── ③ 重复单位检测器 ──

const DUPLICATE_UNIT_LITERAL_RE =
  /(?<![A-Za-z])emem(?![A-Za-z])|(?<![A-Za-z])pxpx(?![A-Za-z])|%%|°°|(?<![A-Za-z])remrem(?![A-Za-z])/g;

const FORMAT_SUFFIX_BY_UNIT = [
  { unit: 'em', suffixRe: /\}\s*em\s*[`"']|\+\s*['"]em['"]/ },
  { unit: 'px', suffixRe: /\}\s*px\s*[`"']|\+\s*['"]px['"]/ },
  { unit: '%', suffixRe: /\}\s*%\s*[`"']|\+\s*['"]%['"]/ },
  { unit: '°', suffixRe: /\}\s*°\s*[`"']|\+\s*['"]°['"]/ },
  { unit: 'rem', suffixRe: /\}\s*rem\s*[`"']|\+\s*['"]rem['"]/ },
];

function findDuplicateUnitViolations(rel, rawSource) {
  const code = stripComments(rawSource);
  const rawLines = rawSource.split('\n');
  const lineOf = (idx) => code.slice(0, idx).split('\n').length;
  const hits = [];

  for (const m of code.matchAll(DUPLICATE_UNIT_LITERAL_RE)) {
    const lineNo = lineOf(m.index);
    hits.push(`${rel}:${lineNo} 存在重复单位字面量「${m[0]}」→ ${(rawLines[lineNo - 1] ?? '').trim()}`);
  }

  for (const comp of ['Slider', 'NumberField']) {
    for (const el of findJsxElements(code, comp)) {
      const unitVal = literalString(getPropExpr(el.openTag, 'unit'));
      if (!unitVal) continue;
      const spec = FORMAT_SUFFIX_BY_UNIT.find((s) => s.unit === unitVal);
      if (!spec) continue;
      const fmtExpr = getPropExpr(el.openTag, 'format');
      if (fmtExpr && spec.suffixRe.test(fmtExpr)) {
        const lineNo = lineOf(el.start);
        hits.push(
          `${rel}:${lineNo} <${comp}> 同时传 unit="${unitVal}" 和自带 ${unitVal} 后缀的 format，运行时会拼成重复单位 → ${(rawLines[lineNo - 1] ?? '').trim()}`,
        );
      }
    }
  }
  return [...new Set(hits)];
}

// ── ④ MediaSlotCard 像素注释常驻渲染检测器 ──

/** 判断 idx 处表达式是否处于 JSX 子节点表达式容器 {...} 中（排除 title/aria-* 属性与解构/对象字面量声明） */
function isJsxChildExpressionAt(code, idx) {
  const before = code.slice(Math.max(0, idx - 260), idx);
  if (/\b(?:title|aria-[\w-]+|placeholder|alt)\s*=\s*\{[^{}]*$/.test(before)) return false;
  return (
    />\s*\{\s*$/.test(before) ||
    />\s*\{[^{}<>]{0,160}?(?:&&|\?|\|\||:)\s*$/.test(before)
  );
}

function findPersistentAspectPixelRenders(rawSource) {
  const code = stripComments(rawSource);
  const rawLines = rawSource.split('\n');
  const hits = [];
  const lineOf = (idx) => code.slice(0, idx).split('\n').length;

  const varNames = new Set(['aspectInfo']);
  const textAliases = new Set();
  const pixelAliases = new Set();

  const assignRe =
    /\b(?:const|let)\s+([A-Za-z_$][\w$]*)\s*(?::[^=;\n]+)?=\s*(?:useMemo\s*\(\s*\(\s*\)\s*=>\s*)?describeSlotAspect\s*\(/g;
  for (const m of code.matchAll(assignRe)) varNames.add(m[1]);

  const destrRe =
    /\b(?:const|let)\s*\{([^}]*)\}\s*=\s*(?:useMemo\s*\(\s*\(\s*\)\s*=>\s*)?describeSlotAspect\s*\(/g;
  for (const m of code.matchAll(destrRe)) {
    for (const part of m[1].split(',')) {
      const piece = part.trim();
      if (!piece) continue;
      const pair = piece.split(':').map((s) => s.trim());
      const field = pair[0];
      const local = pair[1] || pair[0];
      if (!/^[A-Za-z_$][\w$]*$/.test(local)) continue;
      if (field === 'text') textAliases.add(local);
      if (field === 'pixels') pixelAliases.add(local);
    }
  }

  const targetReList = [];
  for (const v of varNames) {
    targetReList.push(new RegExp(`\\b${v}\\s*\\.\\s*(?:text|pixels)\\b`, 'g'));
  }
  for (const alias of textAliases) {
    targetReList.push(new RegExp(`(?<![\\w$.])${alias}(?![\\w$])`, 'g'));
  }
  for (const alias of pixelAliases) {
    targetReList.push(new RegExp(`(?<![\\w$.])${alias}(?![\\w$])`, 'g'));
  }
  targetReList.push(/describeSlotAspect\s*\([^;\n]{0,120}\)\s*\.\s*(?:text|pixels)\b/g);

  const seenOffsets = new Set();
  for (const re of targetReList) {
    for (const m of code.matchAll(re)) {
      const idx = m.index;
      if (seenOffsets.has(idx)) continue;
      // 解构声明本身（const { text } = ...）不是渲染位置；这里只认 JSX 子节点表达式位置
      if (!isJsxChildExpressionAt(code, idx)) continue;
      seenOffsets.add(idx);
      const lineNo = lineOf(idx);
      hits.push(
        `MediaSlotCard.tsx:${lineNo} 常驻渲染 describeSlotAspect 像素注释（${m[0].trim()}）→ ${(rawLines[lineNo - 1] ?? '').trim()}`,
      );
    }
  }
  return hits.sort();
}

test('② 错误边界守卫：ModelErrorBoundary.tsx 存在且含捕获/恢复逻辑，SceneObjects.tsx 用它包裹模型渲染', () => {
  const boundaryRel = 'src/three/ModelErrorBoundary.tsx';
  assert.ok(
    fs.existsSync(path.join(ROOT, boundaryRel)),
    `${boundaryRel} 不存在：第 2 席必须新建模型错误边界文件`,
  );

  const boundaryCode = stripComments(read(boundaryRel));
  assert.match(
    boundaryCode,
    /\bclass\s+[A-Za-z_$][\w$]*\s+extends\s+(?:React\.)?(?:Pure)?Component\b/,
    'ModelErrorBoundary 必须实现为 React class 错误边界',
  );
  assert.match(
    boundaryCode,
    /\bcomponentDidCatch\s*\(|\bgetDerivedStateFromError\s*\(/,
    'ModelErrorBoundary 必须包含 componentDidCatch 或 getDerivedStateFromError 错误捕获逻辑',
  );
  assert.match(
    boundaryCode,
    /\bsetState\s*\(|\bgetDerivedStateFromError\s*\(/,
    'ModelErrorBoundary 捕获错误后必须通过 state 更新进入降级/恢复分支',
  );
  assert.match(boundaryCode, /\bchildren\b/, 'ModelErrorBoundary 正常态必须渲染 children');
  assert.match(
    boundaryCode,
    /export\s+(?:default\s+)?class\s+ModelErrorBoundary\b|export\s+default\s+class\s+extends\b|export\s*\{[^}]*\bModelErrorBoundary\b[^}]*\}|export\s+default\s+ModelErrorBoundary\b/,
    'ModelErrorBoundary.tsx 必须导出 ModelErrorBoundary 组件',
  );

  const sceneCode = stripComments(read('src/three/stage/SceneObjects.tsx'));
  assert.match(
    sceneCode,
    /import\s+[^;]*\bModelErrorBoundary\b[^;]*from\s*['"][^'"]*ModelErrorBoundary['"]/,
    'SceneObjects.tsx 必须从 ModelErrorBoundary 模块导入 ModelErrorBoundary',
  );
  const boundaryTags = findJsxElements(sceneCode, 'ModelErrorBoundary');
  assert.ok(boundaryTags.length > 0, 'SceneObjects.tsx 必须渲染 <ModelErrorBoundary>，而非仅导入不使用');

  const wrapsModelRender = boundaryTags.some(
    (el) => /<SceneObjectItem\b/.test(el.inner) || /<Component\b/.test(el.inner),
  );
  assert.ok(
    wrapsModelRender,
    '<ModelErrorBoundary> 的子树必须包裹模型渲染（<SceneObjectItem> 或模型 <Component>），不能只包空节点',
  );
});

test('③ 单位守卫扫描器自检：抓出 emem/pxpx/%%/°° 与 unit+format 双后缀，不误报注释或合法用法', () => {
  const badSample = [
    'const a = "-0.015emem";',
    'const b = "12pxpx";',
    'const c = "50%%";',
    'const d = "45°°";',
    'const remember = 1;',
    '<Slider label="字距" unit="em" format={(v) => `${v.toFixed(3)}em`} />',
    '<NumberField label="宽" unit="px" format={(v) => `${v}px`} />',
    '<Slider label="角" unit="°" format={(v) => `${v}°`} />',
    '<Slider label="不透明度" unit="%" format={(v) => `${Math.round(v * 100)}%`} />',
  ].join('\n');
  const badHits = findDuplicateUnitViolations('bad.tsx', badSample);
  assert.equal(badHits.length, 8, `自检样本应恰好抓出 8 处重复单位（4 字面量 + 4 组件双后缀），实际：\n${badHits.join('\n')}`);

  const goodSample = [
    '// 修复注释：之前显示 -0.015emem / 100%% 是 bug，注释里允许出现讨论文字',
    '/* pxpx 与 °° 也只在注释中提及 */',
    'const s = "remember this value";',
    'const single = `${v.toFixed(3)}em`;',
    '<Slider label="字距" unit="em" format={(v) => v.toFixed(3)} />',
    '<Slider label="字距" format={(v) => `${v.toFixed(3)}em`} />',
    '<Slider label="不透明度" editScale={100} format={(v) => `${Math.round(v * 100)}%`} />',
    '<Slider label="旋转" unit="°" />',
  ].join('\n');
  assert.deepEqual(findDuplicateUnitViolations('good.tsx', goodSample), [], '合法单单位写法与注释说明不得被误报');
});

test('③ 字距单位守卫：src/ui/panels/** 与 src/ui/kit/** 无 emem、pxpx、%%、°° 重复单位拼接', () => {
  const dirs = ['src/ui/panels', 'src/ui/kit'].map((rel) => path.join(ROOT, rel));
  const files = dirs
    .flatMap((dir) => walkUiSourceFiles(dir))
    .map(toPosix)
    .sort();
  assert.ok(files.length > 30, `仅扫描到 ${files.length} 个源码文件，目录遍历可能失效`);

  const violations = [];
  for (const abs of files) {
    const rel = toPosix(path.relative(ROOT, abs));
    const raw = fs.readFileSync(abs, 'utf8');
    violations.push(...findDuplicateUnitViolations(rel, raw));
  }

  assert.deepEqual(
    violations,
    [],
    `发现重复单位拼接（共 ${violations.length} 处）：\n${violations.join('\n')}`,
  );
});

test('④ slop 像素注释检测器自检：能区分常驻 JSX 文本与 title 悬停提示', () => {
  const badSamples = [
    'const aspectInfo = useMemo(() => describeSlotAspect(spec.aspect), [spec.aspect]);\n<div><span>{aspectInfo.text}</span></div>',
    '<div>{describeSlotAspect(spec.aspect).text}</div>',
    '<div>{aspectInfo.pixels}</div>',
    '{!filled && <span>{aspectInfo.text}</span>}',
    'const info = describeSlotAspect(spec.aspect);\n<p>{info.text}</p>',
    'const { text: aspectText } = describeSlotAspect(spec.aspect);\n<span>{aspectText}</span>',
  ];
  for (const [i, src] of badSamples.entries()) {
    assert.ok(
      findPersistentAspectPixelRenders(src).length > 0,
      `坏样本 #${i + 1} 应被判定为常驻渲染像素注释：${src}`,
    );
  }

  const goodSamples = [
    'export function describeSlotAspect(a) { return { ratio: "1:1", pixels: "1200×1200", text: "1:1 · 1200×1200" }; }',
    'const aspectInfo = useMemo(() => describeSlotAspect(spec.aspect), [spec.aspect]);\n<div title={aspectInfo.text}><span>{ACCEPT_LABEL[spec.accept]}</span></div>',
    '<span title={describeSlotAspect(spec.aspect).text}>{spec.label}</span>',
    '<span>{aspectInfo.ratio}</span>',
    'const note = aspectInfo.text;\n<div>{spec.label}</div>',
    '// 已删除 <span>{aspectInfo.text}</span>\n<div>{spec.label}</div>',
  ];
  for (const [i, src] of goodSamples.entries()) {
    assert.deepEqual(
      findPersistentAspectPixelRenders(src),
      [],
      `好样本 #${i + 1} 不应被误判为常驻像素注释：${src}`,
    );
  }
});

test('④ slop 文案守卫：MockupsTab 不含「点击切换当前样机」，MediaSlotCard 无常驻像素注释', () => {
  const mockupsRaw = read('src/ui/panels/sidebar/MockupsTab.tsx');
  assert.ok(
    !mockupsRaw.includes('点击切换当前样机'),
    'MockupsTab.tsx 不得再包含「点击切换当前样机」说明文案（左栏底部该说明应删除）',
  );

  const slotHits = findPersistentAspectPixelRenders(read('src/ui/panels/inspector/MediaSlotCard.tsx'));
  assert.deepEqual(
    slotHits,
    [],
    `MediaSlotCard.tsx 不得常驻渲染 describeSlotAspect 的像素注释（如 1:1 · 1200×1200）：\n${slotHits.join('\n')}`,
  );
});

test('⑦ MockupsTab 卡片守卫：不再渲染贴图位计数与规格副标题，仅保留名称', () => {
  const mockupsCode = stripComments(read('src/ui/panels/sidebar/MockupsTab.tsx'));

  const metaEls = findJsxElements(mockupsCode, 'div').filter((el) => {
    const cls = literalString(getPropExpr(el.openTag, 'className'));
    return cls ? cls.split(/\s+/).includes('af-card__meta') : false;
  });
  assert.equal(metaEls.length, 0, 'MockupsTab 不得再渲染 af-card__meta 规格副标题节点');

  assert.doesNotMatch(
    mockupsCode,
    />\s*\{\s*slotSpecLabel\s*\(/,
    'MockupsTab 不得在 JSX 子节点渲染 slotSpecLabel 副标题（规格信息仅允许放在 title 悬停提示）',
  );
  assert.doesNotMatch(
    mockupsCode,
    />\s*[^<>{}]*个贴图位/,
    'MockupsTab 不得在 JSX 文本子节点直接输出「个贴图位」计数副标题',
  );

  const titleEls = findJsxElements(mockupsCode, 'div').filter(
    (el) => literalString(getPropExpr(el.openTag, 'className')) === 'af-card__title',
  );
  assert.ok(
    titleEls.some((el) => el.inner.includes('m.nameZh')),
    'MockupsTab 卡片仍须保留名称 af-card__title（{m.nameZh}）',
  );
});

test('⑦ SceneTab 背景禁用守卫：环境作背景时禁用并视觉弱化背景分组，关闭后恢复', () => {
  const sceneCode = stripComments(read('src/ui/panels/inspector/SceneTab.tsx'));

  const directWrappers = findJsxElements(sceneCode, 'div').filter((el) => {
    if (!/<SceneBackdropSection\b/.test(el.inner)) return false;
    return !findJsxElements(el.inner, 'div').some((child) =>
      /<SceneBackdropSection\b/.test(child.inner),
    );
  });
  assert.equal(
    directWrappers.length,
    1,
    'SceneTab 应用单一内层容器直接包裹 <SceneBackdropSection /> 承载禁用态',
  );

  const inertExpr = getPropExpr(directWrappers[0].openTag, 'inert');
  assert.ok(inertExpr, '背景分组控件容器必须绑定 inert 以阻断内部按钮、滑杆与色值控件交互');
  assert.ok(
    /\benv\.showAsBackground\b/.test(inertExpr) && !/!\s*env\.showAsBackground/.test(inertExpr),
    `inert 必须正向绑定 env.showAsBackground（开启时禁用、关闭后恢复），实际：${inertExpr}`,
  );

  assert.match(
    sceneCode,
    /env\.showAsBackground\s*\?\s*['"][^'"]*af-backdrop-group--disabled/,
    'SceneTab 须在 env.showAsBackground 时给背景分组加 af-backdrop-group--disabled 弱化类',
  );
  assert.match(
    sceneCode,
    /env\.showAsBackground\s*&&\s*\(?\s*<div[^>]*af-backdrop-group__note[^>]*>\s*已由环境接管/,
    '「已由环境接管」短说明应仅在 env.showAsBackground 为 true 时渲染',
  );

  const panelsCss = read('src/styles/panels.css');
  assert.match(
    panelsCss,
    /\.af-backdrop-group--disabled\s+\.af-backdrop-group__controls\s*\{[^}]*opacity:\s*0\.[0-9]+/,
    'panels.css 须为 af-backdrop-group--disabled 下的背景控件定义 opacity 弱化样式',
  );
});

// ── ⑧ 1.4.0 顶栏与文案守卫（第 4 席） ──

test('⑧ slop 文案守卫：三个面板不含「官方 ·」等「官方」字眼，预设分组为平实命名', () => {
  const panelFiles = [
    'src/ui/panels/TopBar.tsx',
    'src/ui/panels/LeftSidebar.tsx',
    'src/ui/panels/sidebar/PresetsTab.tsx',
  ];
  for (const rel of panelFiles) {
    const raw = read(rel);
    assert.ok(!raw.includes('官方 ·'), `${rel} 不得再包含「官方 ·」前缀`);
    assert.ok(!raw.includes('官方'), `${rel} 不得再出现「官方」字眼（含注释与文案）`);
  }

  const presetsRaw = read('src/ui/panels/sidebar/PresetsTab.tsx');
  assert.ok(
    presetsRaw.includes('`我的预设 (${userPresets.length})`'),
    'PresetsTab 须保留平实分组名「我的预设」',
  );
  assert.ok(
    presetsRaw.includes('`静态场景 (${staticPresets.length})`'),
    'PresetsTab 静态分组标题应为「静态场景 (N)」',
  );
  assert.ok(
    presetsRaw.includes('`动态运镜 (${animatedPresets.length})`'),
    'PresetsTab 动态分组标题应为「动态运镜 (N)」',
  );
});

test('⑧ 侧栏头部守卫：LeftSidebar 不再渲染品牌字标与项目名，头部直接以页签开头', () => {
  const leftCode = stripComments(read('src/ui/panels/LeftSidebar.tsx'));

  assert.ok(!leftCode.includes('af-topbar-brand'), 'LeftSidebar.tsx 不得再渲染 af-topbar-brand 品牌容器');
  assert.ok(
    !leftCode.includes('af-topbar-brand__wordmark'),
    'LeftSidebar.tsx 不得再渲染品牌字标 af-topbar-brand__wordmark',
  );
  assert.doesNotMatch(leftCode, />\s*Vitrine\s*</, 'LeftSidebar.tsx 不得直接输出 Vitrine 字标文本');
  assert.ok(!leftCode.includes('af-sidebar-identity'), 'LeftSidebar.tsx 不得保留 af-sidebar-identity 品牌行');
  assert.ok(
    !/\bProjectNameField\b/.test(leftCode),
    'LeftSidebar.tsx 不得再引入或渲染 ProjectNameField（项目名只在顶栏左组渲染）',
  );

  const heads = findJsxElements(leftCode, 'div').filter(
    (el) => literalString(getPropExpr(el.openTag, 'className')) === 'af-sidebar-head',
  );
  assert.equal(heads.length, 1, 'LeftSidebar 应恰好有一个 af-sidebar-head 头部容器');
  const firstChild = /^\s*<div\s+className="([^"]+)"/.exec(heads[0].inner);
  assert.ok(
    firstChild && firstChild[1] === 'af-panel-tabs-bar',
    'af-sidebar-head 的第一个子节点必须直接是 af-panel-tabs-bar 页签栏',
  );
  assert.match(heads[0].inner, /role="tablist"/, '页签栏内须保留 role="tablist" 的页签组');
});

test('⑧ 顶栏分区守卫：左组字标项目名常显、画质画幅居中组、辅助线与工具导出在右组', () => {
  const topCode = stripComments(read('src/ui/panels/TopBar.tsx'));

  const mainHeaders = findJsxElements(topCode, 'header').filter(
    (el) => literalString(getPropExpr(el.openTag, 'className')) === 'af-hud-top',
  );
  assert.equal(mainHeaders.length, 1, 'TopBar 应恰好有一个主顶栏 <header className="af-hud-top">');

  const groups = findJsxElements(mainHeaders[0].inner, 'div').filter((el) => {
    const cls = literalString(getPropExpr(el.openTag, 'className'));
    return cls ? cls.split(/\s+/).includes('af-topbar-group') : false;
  });
  assert.equal(groups.length, 3, '顶栏应按左 / 中 / 右三个 af-topbar-group 分组渲染');

  const byModifier = (mod) =>
    groups.filter((el) => literalString(getPropExpr(el.openTag, 'className')).split(/\s+/).includes(mod));

  const lefts = byModifier('af-topbar-group--left');
  const centers = byModifier('af-topbar-group--center');
  const rights = byModifier('af-topbar-group--right');
  assert.equal(lefts.length, 1, '缺少 af-topbar-group--left 左组');
  assert.equal(centers.length, 1, '缺少 af-topbar-group--center 中段组');
  assert.equal(rights.length, 1, '缺少 af-topbar-group--right 右组');

  const leftInner = lefts[0].inner;
  assert.ok(leftInner.includes('af-topbar-toggle-slot--sidebar'), '左组须包含侧栏开关');
  assert.match(
    leftInner,
    /<div\s+className="af-topbar-brand">\s*<span\s+className="af-topbar-brand__wordmark">\s*Vitrine\s*<\/span>/,
    '左组须渲染 Vitrine 品牌字标',
  );
  assert.ok(
    leftInner.trimEnd().endsWith('<ProjectNameField />'),
    'ProjectNameField 须作为左组顶层末尾子节点常显（不被 sidebarOpen 条件包裹）',
  );
  assert.doesNotMatch(
    leftInner,
    /\{\s*!?sidebarOpen\s*&&[\s\S]{0,120}(?:af-topbar-brand|ProjectNameField)/,
    '左组字标与项目名不得按 sidebarOpen 条件增删（kubai 028 防跳动）',
  );

  const centerInner = centers[0].inner;
  assert.ok(centerInner.includes('af-topbar-quality'), '中段组须包含画质切换 af-topbar-quality');
  assert.match(centerInner, /<AspectRatioPicker\s*\/>/, '中段组须包含画幅选择 AspectRatioPicker');
  assert.ok(!/<GuidesMenu\b/.test(centerInner), '辅助线菜单不应放在中段组');

  const rightInner = rights[0].inner;
  assert.match(rightInner, /<GuidesMenu\s*\/>/, '右组须保留辅助线菜单 GuidesMenu');
  assert.ok(rightInner.includes('af-topbar-utility'), '右组须保留工具开关组 af-topbar-utility');
  assert.match(rightInner, /<CircleQuestionMark\b/, '右组须保留帮助入口');
  assert.match(rightInner, /<EyeOff\b/, '右组须保留隐藏界面（HUD）入口');
  assert.ok(rightInner.includes('af-topbar-toggle-slot--inspector'), '右组须保留检查器开关');
  assert.ok(rightInner.includes('af-topbar-export-slot'), '右组须保留导出按钮');

  const chromeCss = read('src/styles/chrome.css').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(
    chromeCss,
    /\.af-hud-top\s*\{[^}]*display:\s*grid;[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s+auto\s+minmax\(0,\s*1fr\)/,
    'chrome.css 须用左右等宽 1fr + 中间 auto 的三列网格保证中段恒居中',
  );
  assert.match(
    chromeCss,
    /\.af-hud-top\[data-macos='true'\]\s*\{[^}]*padding-left:[^}]*92px/,
    'chrome.css 须为 macOS 顶栏预留避开红绿灯的 92px 左侧净距',
  );
  assert.ok(!chromeCss.includes('.af-sidebar-identity'), 'chrome.css 不得残留已删除的侧栏品牌行样式');

  const appCss = read('src/app.css');
  assert.match(
    appCss,
    /\.af-shell\[data-platform='win32'\]\s+\.af-hud-top\s*\{[^}]*padding-right:\s*146px/,
    'Windows 右上角 146px 系统按钮留白不得改变',
  );
});

// ── ⑨ 导出异常传播守卫（6.3-astra P1 回归） ──

function extractBracedAt(code, openBraceIdx) {
  assert.equal(code[openBraceIdx], '{', 'extractBracedAt 必须从 { 开始');
  let depth = 0;
  for (let i = openBraceIdx; i < code.length; i++) {
    if (code[i] === '{') depth += 1;
    else if (code[i] === '}') {
      depth -= 1;
      if (depth === 0) return { body: code.slice(openBraceIdx + 1, i), end: i + 1 };
    }
  }
  throw new Error('代码块花括号未闭合');
}

function extractFunctionSource(code, fnName) {
  const re = new RegExp(`\\bfunction\\s+${fnName}\\s*\\(`, 'g');
  const m = re.exec(code);
  assert.ok(m, `未找到函数 ${fnName}`);
  const openBrace = code.indexOf('{', m.index + m[0].length);
  assert.ok(openBrace > m.index, `${fnName} 缺少函数体`);
  const block = extractBracedAt(code, openBrace);
  return {
    signature: code.slice(m.index, openBrace).trim(),
    body: block.body,
    source: code.slice(m.index, block.end),
  };
}

test('⑨ 导出渲染异常守卫：renderFrameAt 渲染抛错外抛且恢复 renderTarget，预览补帧保留容错', () => {
  const code = stripComments(read('src/three/stage/canvasBridge.ts'));
  const renderFn = extractFunctionSource(code, 'renderCurrentContext');
  assert.match(
    renderFn.signature,
    /\bpropagateErrors\s*=\s*false\b/,
    'renderCurrentContext 必须默认保持预览容错（propagateErrors 默认 false）',
  );

  const renderCatchRe = /\bcatch\s*\(\s*error\s*\)\s*\{/g;
  const renderCatchMatch = renderCatchRe.exec(renderFn.source);
  assert.ok(renderCatchMatch, 'renderCurrentContext 必须保留渲染异常 catch 分支');
  const renderCatchOpen = renderCatchMatch.index + renderCatchMatch[0].lastIndexOf('{');
  const renderCatchBody = extractBracedAt(renderFn.source, renderCatchOpen).body;

  const resetIdx = renderCatchBody.indexOf('setRenderTarget(null)');
  const throwMatch = /if\s*\(\s*propagateErrors\s*\)\s*\{\s*throw\b/.exec(renderCatchBody);
  assert.ok(throwMatch, '导出模式（propagateErrors=true）下渲染 catch 必须重新抛出异常，不得静默吞掉');
  assert.ok(resetIdx !== -1 && resetIdx < throwMatch.index, '抛出异常前仍须先将 renderTarget 恢复为 null');
  assert.match(
    renderCatchBody,
    /\blogThrottled\s*\(\s*['"]render['"]/,
    '预览容错分支仍须保留限流日志与跳过绘制',
  );

  const previewFn = extractFunctionSource(code, 'requestStageRenderNow');
  assert.match(
    previewFn.body,
    /\brenderCurrentContext\s*\(\s*(?:false)?\s*\)/,
    'requestStageRenderNow（上下文恢复 / 预览补帧）必须走非抛出模式',
  );

  const frameFn = extractFunctionSource(code, 'renderFrameAt');
  assert.match(frameFn.signature, /^function\s+renderFrameAt\s*\(\s*time:\s*number\s*\)\s*:\s*Promise<void>/);
  const exportRenderCalls = [...frameFn.body.matchAll(/\brenderCurrentContext\s*\(([^)]*)\)/g)];
  assert.equal(exportRenderCalls.length, 2, 'renderFrameAt 应执行两次精确强制渲染');
  for (const call of exportRenderCalls) {
    assert.equal(
      call[1].trim(),
      'true',
      'renderFrameAt 的每次 renderCurrentContext 都必须开启异常传播（true），不得复用预览吞错模式',
    );
  }

  // 导出取帧链路仍经由 renderFrameAt，且既有 try/finally 清理与模型错误阻断协同不变
  for (const rel of ['src/export/still.ts', 'src/export/video.ts']) {
    const exportCode = stripComments(read(rel));
    assert.match(exportCode, /\bawait\s+renderFrameAt\s*\(/, `${rel} 仍须通过 renderFrameAt 取帧`);
    assert.match(exportCode, /\bhasModelErrorBlockingExport\s*\(/, `${rel} 仍须保留模型错误阻断检查`);
    assert.match(exportCode, /\bfinally\s*\{/, `${rel} 仍须保留 try/finally 清理`);
  }
});

test('⑨ 导出 seek 异常守卫：renderFrameAt 视频 seek 失败立即重抛且不继续渲染', () => {
  const code = stripComments(read('src/three/stage/canvasBridge.ts'));
  const frameFn = extractFunctionSource(code, 'renderFrameAt');
  const seekIdx = frameFn.body.indexOf('await seekVideosForExport(time)');
  assert.ok(seekIdx !== -1, 'renderFrameAt 必须先 await seekVideosForExport(time)');

  const catchRe = /\bcatch\s*\(\s*error\s*\)\s*\{/g;
  const seekCatchMatch = catchRe.exec(frameFn.body.slice(seekIdx));
  assert.ok(seekCatchMatch, 'seekVideosForExport 外层必须保留 catch 分支以转换/重抛可读错误');
  const catchAbsStart = seekIdx + seekCatchMatch.index;
  const catchOpen = catchAbsStart + seekCatchMatch[0].lastIndexOf('{');
  const seekCatch = extractBracedAt(frameFn.body, catchOpen);

  assert.match(
    seekCatch.body.trim(),
    /^throw\b[\s\S]*\berror\b/,
    'seek catch 必须重新抛出该异常（或以其为 cause 的可读 Error），不得记录日志后继续渲染',
  );

  const firstRenderIdx = frameFn.body.search(/\brenderCurrentContext\s*\(/);
  assert.ok(firstRenderIdx !== -1 && seekCatch.end <= firstRenderIdx, 'seek 失败必须在任何强制渲染之前中止');
  const renderRegion = frameFn.body.slice(firstRenderIdx);
  assert.doesNotMatch(
    renderRegion,
    /\bcatch\b/,
    'renderFrameAt 的强制渲染调用不得再包一层吞错 catch，渲染异常须原样传播给导出管线',
  );
});
