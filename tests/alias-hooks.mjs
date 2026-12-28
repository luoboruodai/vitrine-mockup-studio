/**
 * Node 测试用模块解析钩子：把 `@/x` 映射到 `src/x`，并为无扩展名导入补 `.ts/.tsx/index.ts`。
 * 使用 Node 内置 `registerHooks`（同步、同线程），不引入额外测试框架。
 */
import { registerHooks } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
const EXTS = ['.ts', '.tsx', '.js', '.mjs'];

function resolveFile(abs) {
  if (fs.existsSync(abs) && fs.statSync(abs).isFile()) return abs;
  for (const ext of EXTS) {
    if (fs.existsSync(abs + ext)) return abs + ext;
  }
  for (const ext of EXTS) {
    const idx = path.join(abs, `index${ext}`);
    if (fs.existsSync(idx)) return idx;
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const hit = resolveFile(path.join(SRC, specifier.slice(2)));
      if (hit) return { url: pathToFileURL(hit).href, shortCircuit: true };
    }
    if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL?.startsWith('file:')) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      if (parentDir.startsWith(SRC)) {
        const hit = resolveFile(path.resolve(parentDir, specifier));
        if (hit) return { url: pathToFileURL(hit).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});
