#!/usr/bin/env node
// 兼容入口：旧 cli/artfan-render.mjs 已更名为 cli/vitrine-render.mjs，此处仅做转发。
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
export * from './vitrine-render.mjs';
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  process.stderr.write('[vitrine-cli] 弃用提示：cli/artfan-render.mjs 已更名为 cli/vitrine-render.mjs，正在转发到新入口。\n');
  const { main } = await import('./vitrine-render.mjs');
  try { process.exitCode = await main(process.argv.slice(2)); } catch (err) { process.stderr.write(`错误：${err?.message || err}\n`); process.exitCode = err?.exitCode ?? 1; }
}
