/**
 * Vitrine 品牌一致性守卫：
 *  1. package.json 的 name / version / productName / appId 为 Vitrine 契约值
 *  2. index.html <title> 含 Vitrine；中英 README 存在、非空且含 Vitrine
 *  3. 应用图标（png / icns / ico）与社交预览图存在且非空
 *  4. src/、electron/、cli/（跳过 node_modules 与 cli/artfan-render.mjs 兼容 shim）代码中
 *     不再残留 `window.artfan` 或引号包裹的 `artfan:` 通道前缀；
 *     注释与 `.artfan.json` / `--artfan-*` / `artfan.json` 兼容说明不受影响。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const toPosix = (p) => p.split(path.sep).join('/');

/** 收集源码文件，显式跳过 node_modules */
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

const CODE_EXTS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts', '.css']);

/**
 * 去除注释（保留字符串字面量内容与换行位置，便于准确报行号）。
 * 注释里允许写「兼容 .artfan.json」「原 window.artfan 已迁移」等说明，不参与残留判定。
 */
function stripComments(src) {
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
        i += 2;
      } else {
        if (c === '\n') out += '\n';
        i += 1;
      }
      continue;
    }
    if (f.type === 'single' || f.type === 'double') {
      out += c;
      if (c === '\\' && i + 1 < src.length) {
        out += src[i + 1];
        i += 2;
        continue;
      }
      if ((f.type === 'single' && c === "'") || (f.type === 'double' && c === '"')) stack.pop();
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

    // code
    if (c === '/' && n === '/') {
      stack.push({ type: 'line' });
      i += 2;
      continue;
    }
    if (c === '/' && n === '*') {
      stack.push({ type: 'block' });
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

/** 精准匹配 window.artfan 与引号包裹的 artfan: 前缀（不含 .artfan.json / --artfan-* 兼容写法） */
function findLegacyBrandHits(relFile, rawSource) {
  const stripped = stripComments(rawSource);
  const lines = stripped.split('\n');
  const rawLines = rawSource.split('\n');
  const hits = [];

  const collect = (re, label) => {
    for (const m of stripped.matchAll(re)) {
      const lineNo = stripped.slice(0, m.index).split('\n').length;
      const snippet = (rawLines[lineNo - 1] ?? lines[lineNo - 1] ?? '').trim();
      hits.push(`${relFile}:${lineNo} 残留 ${label} → ${snippet}`);
    }
  };

  collect(/\bwindow\s*\.\s*artfan\b/g, 'window.artfan');
  collect(/(['"`])artfan:/g, "'artfan: 前缀");
  return hits;
}

test('package.json 品牌字段符合 Vitrine 契约', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.name, 'vitrine-mockup-studio', 'package.json name 必须为 vitrine-mockup-studio');
  assert.ok(typeof pkg.version === 'string' && pkg.version.trim().length > 0, 'package.json version 必须存在且非空');
  assert.ok(pkg.build && typeof pkg.build === 'object', 'package.json 缺少 build 配置');
  assert.equal(pkg.build.productName, 'Vitrine', 'build.productName 必须为 Vitrine');
  assert.equal(pkg.build.appId, 'app.vitrine.studio', 'build.appId 必须为 app.vitrine.studio');
});

test('index.html 标题与中英 README 均带 Vitrine 品牌', () => {
  const html = read('index.html');
  const titleMatch = /<title>([^<]*)<\/title>/i.exec(html);
  assert.ok(titleMatch, 'index.html 缺少 <title>');
  assert.ok(titleMatch[1].includes('Vitrine'), `index.html 标题未包含 Vitrine：${titleMatch[1]}`);

  for (const rel of ['README.md', 'README.en.md']) {
    const full = path.join(ROOT, rel);
    assert.ok(fs.existsSync(full), `${rel} 不存在`);
    const content = fs.readFileSync(full, 'utf8');
    assert.ok(content.trim().length > 0, `${rel} 内容为空`);
    assert.ok(content.includes('Vitrine'), `${rel} 未包含 Vitrine`);
  }
});

test('应用图标与社交预览资产均存在且非空', () => {
  const assets = [
    'build/icon.png',
    'build/icon.icns',
    'build/icon.ico',
    'build/social-preview.png',
  ];
  for (const rel of assets) {
    const full = path.join(ROOT, rel);
    assert.ok(fs.existsSync(full), `缺少品牌资产：${rel}`);
    const stat = fs.statSync(full);
    assert.ok(stat.isFile() && stat.size > 0, `品牌资产为空文件：${rel}`);
  }
});

test('品牌残留匹配器不误伤兼容写法，也不漏检真实残留（自检）', () => {
  const allowed = [
    '// 兼容 .artfan.json；原 window.artfan 与 \'artfan:open-project\' 已迁移',
    '/* 旧版 window.artfan 与 "artfan:save-file" 仅供历史说明 */',
    "const legacyExt = '.artfan.json';",
    "const legacyFlags = ['--artfan-cli=1', '--artfan-headless=1'];",
    "const filters = ['artfan.json', 'json'];",
    'const env = process.env.ARTFAN_CLI_JOB;',
  ].join('\n');
  assert.deepEqual(findLegacyBrandHits('compat-sample.ts', allowed), []);

  assert.equal(findLegacyBrandHits('bad-window.ts', 'const b = window.artfan;').length, 1);
  assert.equal(findLegacyBrandHits('bad-ipc.ts', "ipcRenderer.invoke('artfan:save-file');").length, 1);
  assert.equal(findLegacyBrandHits('bad-tpl.ts', 'const ch = `artfan:${name}`;').length, 1);
  assert.equal(
    findLegacyBrandHits('bad-comment-adjacent.ts', 'const u = /https?:\\/\\//.source; const b = window.artfan;').length,
    1,
  );
});

test('src/、electron/、cli/ 代码无 window.artfan 与 artfan: 通道残留（兼容 shim 除外）', () => {
  const roots = ['src', 'electron', 'cli'].map((d) => path.join(ROOT, d));
  const scanned = [];
  const violations = [];

  for (const base of roots) {
    for (const full of walkSourceFiles(base)) {
      const rel = toPosix(path.relative(ROOT, full));
      if (rel === 'cli/artfan-render.mjs') continue; // 兼容转发 shim 由 S6 单独维护
      if (!CODE_EXTS.has(path.extname(full))) continue;
      scanned.push(rel);
      violations.push(...findLegacyBrandHits(rel, fs.readFileSync(full, 'utf8')));
    }
  }

  assert.ok(scanned.length > 50, `仅扫描到 ${scanned.length} 个源码文件，遍历逻辑可能失效`);
  assert.deepEqual(violations.sort(), [], `发现旧品牌残留：\n${violations.sort().join('\n')}`);
});
