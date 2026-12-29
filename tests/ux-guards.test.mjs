/**
 * Vitrine 1.0.1 体验回归守卫（对应 .crew-vitrine-ux1.md 六席契约）：
 *  1. DropOverlay 必须从 useFileDrop(...) 解构 dragging，不得把返回对象整体赋给变量；
 *     useFileDrop 的返回类型注解与返回语句仍保持 `{ dragging: boolean }` 契约（两边对齐）。
 *  2. 全仓扫描 `src/`：返回类型注解为对象字面量（`): { ... } {`）的自定义 `use*` Hook，
 *     其返回值被未解构地赋给单个变量后，不得直接用于布尔上下文
 *     （`if (!x)`、`if (x)`、`x &&`、`!x`、`x ?`），并附扫描器自检防止正则失效空跑。
 *  3. electron/main.ts 默认窗口尺寸不得硬编码 `width: 1520` / `height: 940` 铺满屏幕，
 *     必须基于 `workAreaSize` / `workArea` 自适应、具备 `center` 居中逻辑与窗口状态持久化。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const toPosix = (p) => p.split(path.sep).join('/');

/** 收集源码文件，显式跳过 node_modules 与 .git */
function walkSourceFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkSourceFiles(full, out);
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

/**
 * 剥离注释（保留换行位置，报行号与原始文件一致）。
 * keepStrings = true：保留字符串字面量内容（用于断言 'window-state.json' 等字面量）；
 * keepStrings = false：字符串与正则内部内容替换为空格（保留首尾引号与 `${...}` 内真实代码），
 *   避免字符串/注释里的示例代码或花括号造成误报或干扰括号配对。
 * 注释首尾各补一个空格，避免被注释分隔的关键字与标识符拼在一起导致漏检。
 */
function stripCode(src, { keepStrings = true } = {}) {
  const stack = [{ type: 'code', braces: 0, fromTemplate: false }];
  const top = () => stack[stack.length - 1];
  let out = '';
  let i = 0;
  let prevChar = '';

  const regexAllowedAfter = (ch, pos) => {
    if (!ch) return true;
    if ('([{,=:!&|?+-*~%^<>;'.includes(ch)) return true;
    const word = /([A-Za-z_$][\w$]*)\s*$/.exec(src.slice(0, pos));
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
      } else {
        if (c === '\n') out += '\n';
        i += 1;
      }
      continue;
    }
    if (f.type === 'single' || f.type === 'double') {
      if (keepStrings) {
        out += c;
      } else if (c === '\\' && i + 1 < src.length) {
        out += n === '\n' ? ' \n' : '  ';
      } else if ((f.type === 'single' && c === "'") || (f.type === 'double' && c === '"')) {
        out += c;
      } else {
        out += c === '\n' ? '\n' : ' ';
      }
      if (c === '\\' && i + 1 < src.length) {
        if (keepStrings) out += src[i + 1];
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
        out += keepStrings ? c + n : n === '\n' ? ' \n' : '  ';
        i += 2;
        continue;
      }
      if (c === '`') {
        stack.pop();
        out += '`';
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
      out += keepStrings ? c : c === '\n' ? '\n' : ' ';
      i += 1;
      continue;
    }
    if (f.type === 'regex') {
      if (c === '\\' && i + 1 < src.length) {
        out += keepStrings ? c + n : '  ';
        i += 2;
        continue;
      }
      if (c === '[') f.inClass = true;
      else if (c === ']') f.inClass = false;
      else if (c === '/' && !f.inClass) {
        stack.pop();
        prevChar = '/';
      }
      out += keepStrings || c === '/' ? c : ' ';
      i += 1;
      continue;
    }

    // code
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
      i += 1;
      continue;
    }
    if (c === '/' && regexAllowedAfter(prevChar, i)) {
      stack.push({ type: 'regex', inClass: false });
      out += c;
      i += 1;
      continue;
    }
    if (c === '{') f.braces += 1;
    else if (c === '}') {
      if (f.fromTemplate && f.braces === 0) {
        stack.pop();
        out += '}';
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

/** 在已剥离注释/字符串的代码中做括号配对，返回闭合符号下标（未闭合返回 -1） */
function findMatching(src, openIdx, openCh, closeCh) {
  let depth = 0;
  for (let i = openIdx; i < src.length; i++) {
    if (src[i] === openCh) depth += 1;
    else if (src[i] === closeCh) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 抽取指定名称过滤条件下的 `function name(...) { ... }` 完整函数块（含函数头与花括号体）。
 * 用 keepStrings=false 的等长代码做括号配对（忽略字符串内花括号），再从 keepStrings=true 的等长代码切片，
 * 保证 `'resize'`、`'window-state.json'` 等字符串字面量仍可被断言匹配。
 */
function extractNamedFunctionBlocks(rawSource, nameFilter) {
  const withStrings = stripCode(rawSource, { keepStrings: true });
  const noStrings = stripCode(rawSource, { keepStrings: false });
  const blocks = [];
  const fnRe = /\bfunction\s+([A-Za-z_$][\w$]*)\s*\(/g;

  for (const m of noStrings.matchAll(fnRe)) {
    const name = m[1];
    if (nameFilter && !nameFilter(name)) continue;

    const openParen = m.index + m[0].lastIndexOf('(');
    const closeParen = findMatching(noStrings, openParen, '(', ')');
    if (closeParen === -1) continue;

    let i = closeParen + 1;
    while (i < noStrings.length && /\s/.test(noStrings[i])) i += 1;
    // 跳过 `: ReturnType` 返回类型注解，定位真正的函数体起始 '{'
    if (noStrings[i] === ':') {
      let angle = 0;
      i += 1;
      while (i < noStrings.length) {
        const ch = noStrings[i];
        if (ch === '<') angle += 1;
        else if (ch === '>') angle = Math.max(0, angle - 1);
        if (angle === 0 && ch === '{') {
          const closeT = findMatching(noStrings, i, '{', '}');
          if (closeT === -1) break;
          let after = closeT + 1;
          while (after < noStrings.length && /\s/.test(noStrings[after])) after += 1;
          // 若该 '{'...'}' 后紧跟另一个 '{'，说明它是内联返回类型字面量，真正的函数体在下一个 '{'
          if (noStrings[after] === '{') i = after;
          break;
        }
        if (ch === ';') break; // 无函数体的签名声明
        i += 1;
      }
    }
    if (noStrings[i] !== '{') continue;
    const closeBrace = findMatching(noStrings, i, '{', '}');
    if (closeBrace === -1) continue;

    blocks.push({ name, code: withStrings.slice(m.index, closeBrace + 1) });
  }
  return blocks;
}

/**
 * 从源码中收集「返回类型注解为对象字面量」的自定义 use* Hook 名集合。
 * 支持 `function useX(...): { ... } {`（含泛型、多行返回类型、回调参数内嵌套括号）
 * 与 `const useX = (...): { ... } => {` 两种声明形式；排除数组、命名接口、`void` 等返回类型。
 */
function collectObjectReturningHooks(rawSource, out = new Set()) {
  const code = stripCode(rawSource, { keepStrings: false });
  const skipWs = (idx) => {
    let i = idx;
    while (i < code.length && /\s/.test(code[i])) i += 1;
    return i;
  };

  const checkReturnType = (name, afterParenIdx, kind) => {
    let i = skipWs(afterParenIdx);
    if (code[i] !== ':') return;
    i = skipWs(i + 1);
    if (code[i] !== '{') return;
    const typeEnd = findMatching(code, i, '{', '}');
    if (typeEnd === -1) return;
    i = skipWs(typeEnd + 1);
    if (kind === 'function') {
      if (code[i] === '{') out.add(name);
      return;
    }
    if (code[i] === '=' && code[i + 1] === '>') {
      i = skipWs(i + 2);
      if (code[i] === '{') out.add(name);
    }
  };

  const fnRe = /\bfunction\s+(use[A-Z][A-Za-z0-9_$]*)\b/g;
  for (const m of code.matchAll(fnRe)) {
    let i = skipWs(m.index + m[0].length);
    if (code[i] === '<') {
      let angle = 0;
      while (i < code.length) {
        if (code[i] === '=' && code[i + 1] === '>') {
          i += 2;
          continue;
        }
        if (code[i] === '<') angle += 1;
        else if (code[i] === '>') {
          angle -= 1;
          if (angle === 0) {
            i += 1;
            break;
          }
        }
        i += 1;
      }
      i = skipWs(i);
    }
    if (code[i] !== '(') continue;
    const paramEnd = findMatching(code, i, '(', ')');
    if (paramEnd === -1) continue;
    checkReturnType(m[1], paramEnd + 1, 'function');
  }

  const arrowRe = /\b(?:const|let)\s+(use[A-Z][A-Za-z0-9_$]*)\s*=\s*(?:async\s*)?\(/g;
  for (const m of code.matchAll(arrowRe)) {
    const openParen = m.index + m[0].lastIndexOf('(');
    const paramEnd = findMatching(code, openParen, '(', ')');
    if (paramEnd === -1) continue;
    checkReturnType(m[1], paramEnd + 1, 'arrow');
  }

  return out;
}

/**
 * 扫描 `const <id> = <Hook>(...)`（未解构）且后续在所在词法块内把 `<id>` 直接当布尔用的位置。
 * 返回字符串违规列表；每个违规行最多记一条（避免 `if (!x)` 被多个模式重复计数）。
 */
function findHookObjectBooleanMisuse(relFile, rawSource, hookNames) {
  const names = [...hookNames].sort((a, b) => b.length - a.length);
  if (names.length === 0) return [];

  const code = stripCode(rawSource, { keepStrings: false });
  const rawLines = rawSource.split('\n');
  const hookAlt = names.map(escapeRegExp).join('|');
  const bindingRe = new RegExp(
    `\\b(?:const|let|var)\\s+([A-Za-z_$][\\w$]*)\\s*(?::[^=;\\n]+)?=\\s*(${hookAlt})\\s*\\(`,
    'g',
  );
  const hits = [];

  for (const m of code.matchAll(bindingRe)) {
    const id = m[1];
    const hookName = m[2];
    const bindingIdx = m.index;

    // 限定在该声明所在的词法块（通常是组件函数体）内，避免后续函数里同名布尔变量误报
    let scopeEnd = code.length;
    let depth = 0;
    for (let i = bindingIdx - 1; i >= 0; i--) {
      if (code[i] === '}') depth += 1;
      else if (code[i] === '{') {
        if (depth === 0) {
          const closeIdx = findMatching(code, i, '{', '}');
          if (closeIdx !== -1) scopeEnd = closeIdx;
          break;
        }
        depth -= 1;
      }
    }

    const searchStart = m.index + m[0].length;
    if (searchStart >= scopeEnd) continue;
    const scopeText = code.slice(searchStart, scopeEnd);
    const idPat = escapeRegExp(id);
    const patterns = [
      [`if (!${id})`, new RegExp(`\\bif\\s*\\(\\s*!\\s*${idPat}(?![\\w$.])`, 'g')],
      [`if (${id})`, new RegExp(`\\bif\\s*\\(\\s*${idPat}(?=\\s*\\))`, 'g')],
      [`${id} &&`, new RegExp(`(?<![\\w$.])${idPat}\\s*&&`, 'g')],
      [`!${id}`, new RegExp(`(?<![\\w$])!\\s*${idPat}(?![\\w$.])`, 'g')],
      [`${id} ?`, new RegExp(`(?<![\\w$.])${idPat}\\s*\\?(?![.?])`, 'g')],
    ];

    const lineLabels = new Map();
    for (const [label, re] of patterns) {
      for (const bm of scopeText.matchAll(re)) {
        const absIdx = searchStart + bm.index;
        const lineNo = code.slice(0, absIdx).split('\n').length;
        if (!lineLabels.has(lineNo)) lineLabels.set(lineNo, new Set());
        lineLabels.get(lineNo).add(label);
      }
    }

    for (const lineNo of [...lineLabels.keys()].sort((a, b) => a - b)) {
      const labels = [...lineLabels.get(lineNo)].sort().join(' / ');
      const snippet = (rawLines[lineNo - 1] ?? '').trim();
      hits.push(
        `${relFile}:${lineNo} ${hookName}() 返回值未解构赋给 ${id} 并被直接当布尔用（${labels}）→ ${snippet}`,
      );
    }
  }

  return hits;
}

const DROP_DESTRUCTURE_RE = /\bconst\s*\{[^}]*\bdragging\b[^}]*\}\s*=\s*useFileDrop\s*\(/;
const DROP_UNDECOMPOSED_RE = /\b(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*(?::[^=;\n]+)?=\s*useFileDrop\s*\(/;
const HOOK_OBJECT_SIGNATURE_RE =
  /\bfunction\s+useFileDrop\b[\s\S]*?\)\s*:\s*\{[^}]*\bdragging\s*:\s*boolean\b[^}]*\}\s*\{/;
const AWAIT_CANVAS_ASPECT_CALL_RE = /\bawait\s+waitForCanvasAspectSync\s*\(/;

test('DropOverlay 正确解构 useFileDrop 的 dragging，且 Hook 返回契约保持 { dragging: boolean }', () => {
  const overlayCode = stripCode(read('src/ui/panels/DropOverlay.tsx'));
  assert.match(
    overlayCode,
    DROP_DESTRUCTURE_RE,
    'DropOverlay.tsx 必须通过 `const { dragging } = useFileDrop(...)` 解构出 dragging',
  );
  assert.doesNotMatch(
    overlayCode,
    DROP_UNDECOMPOSED_RE,
    'DropOverlay.tsx 不得写 `const active = useFileDrop(...)` 把返回对象整体赋给单个变量',
  );
  assert.ok(
    (overlayCode.match(/\bdragging\b/g) ?? []).length >= 2,
    'DropOverlay.tsx 解构出 dragging 后必须在渲染或条件判断中实际使用它',
  );

  const hookCode = stripCode(read('src/three/media/useFileDrop.ts'));
  assert.match(
    hookCode,
    HOOK_OBJECT_SIGNATURE_RE,
    'useFileDrop.ts 的 useFileDrop 返回类型注解必须仍是包含 `dragging: boolean` 的对象字面量',
  );
  assert.match(
    hookCode,
    /\breturn\s*\{[^}]*\bdragging\b[^}]*\}/,
    'useFileDrop.ts 的 return 语句仍应返回包含 dragging 的对象',
  );
});

test('扫描器自检：能发现对象字面量返回 Hook、抓全 5 类布尔误用，且不误报注释/字符串/解构/同名布尔', () => {
  const hookDefs = [
    'export function useFileDrop(cb: (assets: string[]) => void): { dragging: boolean } {',
    '  return { dragging: false };',
    '}',
    '// export function useCommentFake(): { bad: boolean } { return { bad: true }; }',
    '/* export function useBlockFake(): { bad: number } { return { bad: 1 }; } */',
    'export function usePanelState(): {',
    '  open: boolean;',
    '  toggle: () => void;',
    '} {',
    '  return { open: false, toggle() {} };',
    '}',
    'export function useFlag(): boolean { return true; }',
    'export function useItems(): string[] { return []; }',
  ].join('\n');

  const discovered = collectObjectReturningHooks(hookDefs);
  assert.deepEqual(
    [...discovered].sort(),
    ['useFileDrop', 'usePanelState'],
    'Hook 发现器应只收集返回类型注解为对象字面量的 use* 函数（排除注释里的伪 Hook、boolean/数组返回）',
  );

  // 5 类布尔上下文各占一行，外加跨作用域同名变量验证
  const badLines = [
    'export function BadIfNot() {',
    '  const active = useFileDrop((a) => a);',
    '  if (!active) return null;',
    '}',
    'export function BadIf() {',
    '  const active = useFileDrop((a) => a);',
    '  if (active) return null;',
    '}',
    'export function BadAnd() {',
    '  const panel = usePanelState();',
    "  return panel && 'open';",
    '}',
    'export function BadBang() {',
    '  const panel = usePanelState();',
    '  const closed = !panel;',
    '  return closed;',
    '}',
    'export function BadTernary() {',
    '  const active = useFileDrop(',
    '    (a) => a,',
    '  );',
    "  return active ? 'yes' : 'no';",
    '}',
  ].join('\n');
  const badHits = findHookObjectBooleanMisuse('bad-sample.tsx', badLines, discovered);
  assert.equal(
    badHits.length,
    5,
    `扫描器应抓出全部 5 类布尔误用（if (!x)、if (x)、x &&、!x、x ?），实际：\n${badHits.join('\n')}`,
  );
  assert.ok(
    badHits.some((h) => h.includes('bad-sample.tsx:3')) &&
      badHits.some((h) => h.includes('bad-sample.tsx:7')) &&
      badHits.some((h) => h.includes('bad-sample.tsx:11')) &&
      badHits.some((h) => h.includes('bad-sample.tsx:15')) &&
      badHits.some((h) => h.includes('bad-sample.tsx:22')),
    `扫描器报出的行号应与原始源码一致：\n${badHits.join('\n')}`,
  );

  const allowed = [
    '// const active = useFileDrop(cb); if (!active) return null;',
    '/* const panel = usePanelState(); if (panel) {} */',
    "const s = 'const x = useFileDrop(cb); if (!x) {}';",
    'const t = `示例：const p = usePanelState(); if (p) {}`;',
    'export function GoodDestructure() {',
    '  const { dragging } = useFileDrop(cb);',
    '  if (!dragging) return null;',
    '  return dragging && `on-${s.length}-${t.length}` ? <div>{dragging}</div> : null;',
    '}',
    'export function GoodProps() {',
    '  const res = useFileDrop(cb);',
    '  if (!res.dragging) return null;',
    '  if (res.dragging) return <span />;',
    '  const a = !res.dragging;',
    '  const b = res.dragging ? 1 : 0;',
    '  const c = res?.dragging && a;',
    '  return a || b || c;',
    '}',
    'export function GoodScopeFirst() {',
    '  const state = usePanelState();',
    '  return state.open;',
    '}',
    'export function GoodScopeSecond() {',
    '  const state = useFlag();',
    '  if (!state) return null;',
    "  return state && state ? 'y' : 'n';",
    '}',
  ].join('\n');
  assert.deepEqual(
    findHookObjectBooleanMisuse('allowed-sample.tsx', allowed, discovered),
    [],
    '扫描器不得误报注释、字符串/模板文本、已解构变量、属性访问、非对象 Hook 或跨函数同名布尔变量',
  );

  // Guard 1 / Guard 3 核心正则同样防呆自检
  assert.doesNotMatch('const { dragging } = useFileDrop(cb);', DROP_UNDECOMPOSED_RE);
  assert.match('const active = useFileDrop(cb); if (!active) return null;', DROP_UNDECOMPOSED_RE);
  assert.match('const { dragging } = useFileDrop(cb);', DROP_DESTRUCTURE_RE);
  assert.doesNotMatch('const { dragging: active } = useFileDrop(cb);', DROP_UNDECOMPOSED_RE);
  assert.match(
    'export function useFileDrop(cb: (a: string[]) => void): { dragging: boolean } { return { dragging: false }; }',
    HOOK_OBJECT_SIGNATURE_RE,
  );

  // P2-05：waitForCanvasAspectSync 调用断言必须拒绝函数声明与未 await 调用
  assert.doesNotMatch(
    'async function waitForCanvasAspectSync(targetRatio: number, timeoutMs = 5000): Promise<void> {}',
    AWAIT_CANVAS_ASPECT_CALL_RE,
  );
  assert.doesNotMatch('waitForCanvasAspectSync(16 / 9);', AWAIT_CANVAS_ASPECT_CALL_RE);
  assert.match('await waitForCanvasAspectSync(task.width / task.height);', AWAIT_CANVAS_ASPECT_CALL_RE);

  // 函数体抽取器自检：能定位函数体且不串到下一个函数
  const sampleBlocks = extractNamedFunctionBlocks(
    'function alpha(): void { if (a) { b(); } } function beta(): void { c(); }',
    (n) => n === 'alpha',
  );
  assert.equal(sampleBlocks.length, 1);
  assert.match(sampleBlocks[0].code, /b\(\)/);
  assert.doesNotMatch(sampleBlocks[0].code, /c\(\)/);
});

test('全仓扫描：src/ 下返回对象字面量的 use* Hook 返回值不得被未解构直接当布尔用', () => {
  const srcRoot = path.join(ROOT, 'src');
  const tsFiles = walkSourceFiles(srcRoot).filter(
    (full) => path.extname(full) === '.ts' || path.extname(full) === '.tsx',
  );
  assert.ok(tsFiles.length > 50, `仅扫描到 ${tsFiles.length} 个 .ts/.tsx 文件，遍历逻辑可能失效`);

  const fileEntries = tsFiles.map((full) => ({
    rel: toPosix(path.relative(ROOT, full)),
    raw: fs.readFileSync(full, 'utf8'),
  }));

  const hookNames = new Set();
  for (const { raw } of fileEntries) collectObjectReturningHooks(raw, hookNames);
  assert.ok(hookNames.size > 0, '未在 src/ 识别到任何返回对象字面量的 use* Hook，Hook 发现器可能失效');
  assert.ok(hookNames.has('useFileDrop'), 'Hook 集合必须包含返回 { dragging: boolean } 的 useFileDrop');

  const violations = [];
  for (const { rel, raw } of fileEntries) {
    violations.push(...findHookObjectBooleanMisuse(rel, raw, hookNames));
  }
  assert.deepEqual(
    violations.sort(),
    [],
    `发现 Hook 返回对象被直接当布尔用（共 ${violations.length} 处）：\n${violations.sort().join('\n')}`,
  );
});

test('waitForCanvasAspectSync 画幅同步守卫在 runCliJob.ts 中被实际 await 调用，而非仅有声明（P2-05）', () => {
  const code = stripCode(read('src/cli-runner/runCliJob.ts'));
  assert.match(
    code,
    AWAIT_CANVAS_ASPECT_CALL_RE,
    'runCliJob.ts 必须写 `await waitForCanvasAspectSync(...)` 实际等待画幅同步（只匹配函数声明不算）',
  );

  // 确保守卫在导出循环内真正执行：声明之后必须存在至少一次 await 调用
  const declMatch = /\b(?:async\s+)?function\s+waitForCanvasAspectSync\b/.exec(code);
  if (declMatch) {
    assert.match(
      code.slice(declMatch.index + declMatch[0].length),
      AWAIT_CANVAS_ASPECT_CALL_RE,
      'waitForCanvasAspectSync 声明之后必须存在对它的 await 调用，不能定义后从未调用',
    );
  }
});

test('electron/main.ts 默认窗口尺寸按工作区自适应并居中，不硬编码 1520×940，且持久化窗口状态', () => {
  const rawMain = read('electron/main.ts');
  const code = stripCode(rawMain);

  assert.doesNotMatch(
    code,
    /\bwidth\s*:\s*1520\b/,
    'electron/main.ts 不得再硬编码 width: 1520',
  );
  assert.doesNotMatch(
    code,
    /\bheight\s*:\s*940\b/,
    'electron/main.ts 不得再硬编码 height: 940',
  );
  assert.doesNotMatch(
    code,
    /\bwidth\s*:\s*1520\b[\s\S]{0,120}?\bheight\s*:\s*940\b|\bheight\s*:\s*940\b[\s\S]{0,120}?\bwidth\s*:\s*1520\b/,
    'electron/main.ts 不得保留 1520×940 硬编码尺寸组合',
  );

  assert.match(
    code,
    /\bworkArea(?:Size)?\b/,
    'electron/main.ts 应引用 workAreaSize（或 workArea）做窗口尺寸自适应计算',
  );
  assert.match(
    code,
    /\bcenter\b/,
    'electron/main.ts 应包含 center 居中逻辑（center 选项或 center() 方法）',
  );

  // P2-05：窗口状态持久化断言收窄到窗口状态相关函数体内，不能被文件里无关的 readFile / writeFile / getBounds / on('close') 满足
  const allFunctions = extractNamedFunctionBlocks(rawMain);
  assert.ok(allFunctions.length >= 5, 'electron/main.ts 函数块抽取异常，未能定位函数体');

  const stateFns = allFunctions.filter(
    (fn) =>
      /windowstate/i.test(fn.name) ||
      /\bWINDOW_STATE_FILENAME\b|\bgetWindowStateFilePath\s*\(/.test(fn.code),
  );
  assert.ok(
    stateFns.length >= 3,
    `窗口状态相关函数（名称含 WindowState 或引用 WINDOW_STATE_FILENAME/getWindowStateFilePath）数量异常：${stateFns.map((f) => f.name).join(', ')}`,
  );
  const stateCluster = stateFns.map((fn) => fn.code).join('\n');

  assert.match(
    code,
    /\bWINDOW_STATE_FILENAME\s*=\s*['"]window-state\.json['"]/,
    'electron/main.ts 应将窗口状态文件名常量 WINDOW_STATE_FILENAME 定义为 window-state.json',
  );
  assert.match(
    stateCluster,
    /\bWINDOW_STATE_FILENAME\b|\bwindow-state\.json\b/,
    '窗口状态持久化函数体内必须引用 WINDOW_STATE_FILENAME（或 window-state.json 字面量）',
  );

  const readFn = stateFns.find(
    (fn) =>
      /\breadFile(?:Sync)?\s*\(/.test(fn.code) &&
      /getWindowStateFilePath|WINDOW_STATE_FILENAME|window-state\.json/.test(fn.code),
  );
  assert.ok(
    readFn,
    `窗口状态持久化必须在同一函数体内既读取 window-state 文件路径又调用 readFileSync/readFile（实际窗口状态函数：${stateFns.map((f) => f.name).join(', ')}）`,
  );
  assert.match(readFn.code, /\bJSON\.parse\s*\(/, `${readFn.name} 读取状态后应 JSON.parse 解析`);

  const writeFn = stateFns.find(
    (fn) =>
      /\bwriteFile(?:Sync)?\s*\(/.test(fn.code) &&
      /getWindowStateFilePath|WINDOW_STATE_FILENAME|window-state\.json/.test(fn.code),
  );
  assert.ok(
    writeFn,
    '窗口状态持久化必须在同一函数体内既定位 window-state 文件路径又调用 writeFileSync/writeFile 写盘',
  );
  assert.match(writeFn.code, /\bJSON\.stringify\s*\(/, `${writeFn.name} 写盘前应 JSON.stringify 序列化状态`);

  const trackFn = stateFns.find(
    (fn) =>
      /\bget(?:Normal)?Bounds\s*\(/.test(fn.code) &&
      /\.on\(\s*['"](?:resize|move|close)['"]/.test(fn.code) &&
      (/\bwriteFile(?:Sync)?\s*\(/.test(fn.code) || /writeSavedWindowState\s*\(|writeNow\s*\(/.test(fn.code)),
  );
  assert.ok(
    trackFn,
    '窗口状态监听函数体内必须同时包含：读取窗口 bounds（getBounds/getNormalBounds）、监听 resize/move/close 事件、以及触发保存写盘',
  );

  // 持久化必须真正接入窗口创建与初始恢复链路，不能只是孤立的死函数
  const placementFns = allFunctions.filter(
    (fn) => fn.name === 'resolveInitialWindowPlacement' || fn.name === 'createMainWindow',
  );
  assert.ok(
    placementFns.some((fn) => /\breadSavedWindowState\s*\(/.test(fn.code)),
    '初始窗口位置/尺寸计算（resolveInitialWindowPlacement）必须实际调用读取窗口状态函数恢复上次状态',
  );
  const mainWindowFn = allFunctions.find((fn) => fn.name === 'createMainWindow');
  assert.ok(mainWindowFn, '必须存在 createMainWindow 函数');
  assert.match(
    mainWindowFn.code,
    /\battachWindowStatePersistence\s*\(/,
    'createMainWindow 创建窗口后必须调用 attachWindowStatePersistence(win) 挂载窗口状态持久化监听',
  );
});
