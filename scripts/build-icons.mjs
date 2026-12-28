#!/usr/bin/env node
/**
 * Vitrine · 范样橱窗 — 图标与社交预览卡片栅格化脚本
 *
 * 零新依赖（仅使用 Node 内置模块 + 系统 Chrome / sips / iconutil）：
 *   1. 无头 Chrome 将 build/icon.svg 渲染为 1024×1024 透明背景 PNG → build/icon.png
 *   2. /usr/bin/sips 生成各尺寸 PNG，/usr/bin/iconutil 生成 build/icon.icns（完整 iconset）
 *   3. 纯 Node 拼装 build/icon.ico（16/24/32/48/64/128/256，PNG 压缩条目）
 *   4. 无头 Chrome 将 build/social-preview.svg 渲染为 1280×640 → build/social-preview.png
 *
 * 用法：node scripts/build-icons.mjs [--only=icon|social]
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inflateSync } from 'node:zlib';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BUILD_DIR = path.join(ROOT, 'build');

const CHROME_BIN =
  process.env.CHROME_BIN ||
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const SIPS_BIN = '/usr/bin/sips';
const ICONUTIL_BIN = '/usr/bin/iconutil';

const ICNS_ICONSET = [
  ['icon_16x16.png', 16],
  ['icon_16x16@2x.png', 32],
  ['icon_32x32.png', 32],
  ['icon_32x32@2x.png', 64],
  ['icon_128x128.png', 128],
  ['icon_128x128@2x.png', 256],
  ['icon_256x256.png', 256],
  ['icon_256x256@2x.png', 512],
  ['icon_512x512.png', 512],
  ['icon_512x512@2x.png', 1024],
];

const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];

function run(cmd, args, label) {
  try {
    return execFileSync(cmd, args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 90_000,
    });
  } catch (err) {
    const stderr = err.stderr ? String(err.stderr).slice(-2000) : '';
    throw new Error(`${label} 失败 (${cmd}): ${err.message}\n${stderr}`);
  }
}

function assertFile(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`预期产物不存在: ${filePath}`);
  }
  const stat = fs.statSync(filePath);
  if (stat.size === 0) {
    throw new Error(`产物为空文件: ${filePath}`);
  }
  return stat.size;
}

function readPngSize(buffer) {
  const sig = '89504e470d0a1a0a';
  if (buffer.length < 24 || buffer.subarray(0, 8).toString('hex') !== sig) {
    throw new Error('不是有效的 PNG 文件（签名不匹配）');
  }
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

/** 解码 Chrome 输出的 8-bit RGBA PNG（仅用于像素级校验） */
function decodeRgbaPng(buffer) {
  const { width, height } = readPngSize(buffer);
  let offset = 8;
  const idat = [];
  let colorType = -1;
  let bitDepth = -1;
  while (offset < buffer.length) {
    const len = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString('ascii');
    const data = buffer.subarray(offset + 8, offset + 8 + len);
    if (type === 'IHDR') {
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + len;
  }
  if (bitDepth !== 8 || colorType !== 6) {
    return null; // 非 RGBA8（如调色板或 RGB），跳过像素级断言
  }
  const raw = inflateSync(Buffer.concat(idat));
  const bpp = 4;
  const stride = width * bpp;
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const rowStart = y * (stride + 1) + 1;
    const outStart = y * stride;
    for (let x = 0; x < stride; x++) {
      const val = raw[rowStart + x];
      const left = x >= bpp ? pixels[outStart + x - bpp] : 0;
      const up = y > 0 ? pixels[outStart - stride + x] : 0;
      const upLeft =
        x >= bpp && y > 0 ? pixels[outStart - stride + x - bpp] : 0;
      let recon;
      switch (filter) {
        case 0:
          recon = val;
          break;
        case 1:
          recon = val + left;
          break;
        case 2:
          recon = val + up;
          break;
        case 3:
          recon = val + ((left + up) >> 1);
          break;
        case 4: {
          const p = left + up - upLeft;
          const pa = Math.abs(p - left);
          const pb = Math.abs(p - up);
          const pc = Math.abs(p - upLeft);
          const pr = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
          recon = val + pr;
          break;
        }
        default:
          throw new Error(`未知 PNG 行过滤器: ${filter}`);
      }
      pixels[outStart + x] = recon & 0xff;
    }
  }
  return { width, height, pixels };
}

/**
 * 使用本机无头 Chrome 将 SVG 渲染为指定尺寸的 PNG。
 * 包裹一层零边距 HTML 并内联 SVG，避免 Chrome 直接打开 .svg 时进入 ImageDocument 居中布局。
 */
function renderSvgWithChrome(svgPath, outPng, width, height, tmpRoot, transparent) {
  const svgMarkup = fs.readFileSync(svgPath, 'utf8').replace(/^\uFEFF/, '').replace(/^<\?xml[^>]*\?>\s*/, '');
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<style>
  html, body {
    margin: 0;
    padding: 0;
    width: ${width}px;
    height: ${height}px;
    overflow: hidden;
    background: ${transparent ? 'transparent' : '#0c0c0e'};
  }
  body > svg {
    display: block;
    width: ${width}px;
    height: ${height}px;
  }
</style>
</head>
<body>${svgMarkup}</body>
</html>`;

  const stem = path.basename(svgPath, path.extname(svgPath));
  const htmlPath = path.join(tmpRoot, `${stem}.html`);
  const profileDir = path.join(tmpRoot, `chrome-profile-${stem}`);
  fs.mkdirSync(profileDir, { recursive: true });
  fs.writeFileSync(htmlPath, html, 'utf8');

  const args = [
    '--headless',
    '--disable-gpu',
    '--hide-scrollbars',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--disable-extensions',
    '--disable-sync',
    `--user-data-dir=${profileDir}`,
    `--window-size=${width},${height}`,
    '--force-device-scale-factor=1',
    '--default-background-color=00000000',
    `--screenshot=${outPng}`,
    pathToFileURL(htmlPath).href,
  ];

  run(CHROME_BIN, args, `Chrome 栅格化 ${path.basename(svgPath)}`);
  assertFile(outPng);
  const { width: pw, height: ph } = readPngSize(fs.readFileSync(outPng));
  if (pw !== width || ph !== height) {
    throw new Error(
      `${outPng} 尺寸不符：期望 ${width}×${height}，实际 ${pw}×${ph}`
    );
  }
}

function buildIco(masterPng, outIco, tmpRoot) {
  const icoDir = path.join(tmpRoot, 'ico-sizes');
  fs.mkdirSync(icoDir, { recursive: true });

  const entries = ICO_SIZES.map((size) => {
    const pngPath = path.join(icoDir, `icon-${size}.png`);
    run(
      SIPS_BIN,
      ['-z', String(size), String(size), masterPng, '--out', pngPath],
      `sips 生成 ICO ${size}px`
    );
    const data = fs.readFileSync(pngPath);
    const dim = readPngSize(data);
    if (dim.width !== size || dim.height !== size) {
      throw new Error(`ICO 条目 ${size}px 尺寸错误: ${dim.width}×${dim.height}`);
    }
    return { size, data };
  });

  const headerSize = 6 + entries.length * 16;
  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: 1 = icon
  header.writeUInt16LE(entries.length, 4);

  let offset = headerSize;
  entries.forEach((entry, i) => {
    const base = 6 + i * 16;
    header.writeUInt8(entry.size === 256 ? 0 : entry.size, base + 0);
    header.writeUInt8(entry.size === 256 ? 0 : entry.size, base + 1);
    header.writeUInt8(0, base + 2); // palette count
    header.writeUInt8(0, base + 3); // reserved
    header.writeUInt16LE(1, base + 4); // color planes
    header.writeUInt16LE(32, base + 6); // bits per pixel
    header.writeUInt32LE(entry.data.length, base + 8);
    header.writeUInt32LE(offset, base + 12);
    offset += entry.data.length;
  });

  fs.writeFileSync(outIco, Buffer.concat([header, ...entries.map((e) => e.data)]));

  // 回读校验 ICO 目录与每个 PNG 条目
  const written = fs.readFileSync(outIco);
  if (written.readUInt16LE(2) !== 1 || written.readUInt16LE(4) !== ICO_SIZES.length) {
    throw new Error('ICO 头校验失败');
  }
  for (let i = 0; i < ICO_SIZES.length; i++) {
    const base = 6 + i * 16;
    const size = written.readUInt8(base) || 256;
    const bytes = written.readUInt32LE(base + 8);
    const pos = written.readUInt32LE(base + 12);
    if (pos + bytes > written.length || size !== ICO_SIZES[i]) {
      throw new Error(`ICO 第 ${i} 个目录项越界或尺寸不符`);
    }
    const dim = readPngSize(written.subarray(pos, pos + bytes));
    if (dim.width !== size || dim.height !== size) {
      throw new Error(`ICO 第 ${i} 个 PNG 条目 IHDR 尺寸不符`);
    }
  }
  return ICO_SIZES.length;
}

function buildIconset(masterPng, outIcns, tmpRoot) {
  const iconsetDir = path.join(tmpRoot, 'icon.iconset');
  fs.mkdirSync(iconsetDir, { recursive: true });

  for (const [name, px] of ICNS_ICONSET) {
    const dest = path.join(iconsetDir, name);
    if (px === 1024) {
      fs.copyFileSync(masterPng, dest);
    } else {
      run(
        SIPS_BIN,
        ['-z', String(px), String(px), masterPng, '--out', dest],
        `sips 生成 iconset ${name}`
      );
    }
    const dim = readPngSize(fs.readFileSync(dest));
    if (dim.width !== px || dim.height !== px) {
      throw new Error(`${name} 尺寸错误: ${dim.width}×${dim.height}`);
    }
  }

  run(
    ICONUTIL_BIN,
    ['-c', 'icns', iconsetDir, '-o', outIcns],
    'iconutil 生成 icon.icns'
  );
  assertFile(outIcns);

  // 用 iconutil 反向解包验证 icns 结构完整
  const verifyDir = path.join(tmpRoot, 'verify.iconset');
  run(
    ICONUTIL_BIN,
    ['-c', 'iconset', outIcns, '-o', verifyDir],
    'iconutil 反向解包校验'
  );
  const unpacked = fs.readdirSync(verifyDir).filter((f) => f.endsWith('.png'));
  if (unpacked.length < 10) {
    throw new Error(`icon.icns 反向解包得到的 PNG 数量异常: ${unpacked.length}`);
  }
  return unpacked.length;
}

function formatBytes(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(2)} MB (${bytes} B)`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB (${bytes} B)`;
  return `${bytes} B`;
}

function main() {
  const onlyArg = process.argv.find((a) => a.startsWith('--only='));
  const only = onlyArg ? onlyArg.split('=')[1] : null;
  if (only && only !== 'icon' && only !== 'social') {
    throw new Error(`未知 --only 参数: ${only}（可选 icon 或 social）`);
  }

  if (!fs.existsSync(CHROME_BIN)) {
    throw new Error(`未找到 Chrome: ${CHROME_BIN}`);
  }
  for (const bin of [SIPS_BIN, ICONUTIL_BIN]) {
    if (!fs.existsSync(bin)) throw new Error(`未找到系统工具: ${bin}`);
  }
  fs.mkdirSync(BUILD_DIR, { recursive: true });

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vitrine-icons-'));
  const report = [];

  try {
    if (!only || only === 'icon') {
      const iconSvg = path.join(BUILD_DIR, 'icon.svg');
      const iconPng = path.join(BUILD_DIR, 'icon.png');
      const iconIcns = path.join(BUILD_DIR, 'icon.icns');
      const iconIco = path.join(BUILD_DIR, 'icon.ico');

      console.log('[1/3] Chrome 渲染 1024×1024 透明母版 icon.png ...');
      renderSvgWithChrome(iconSvg, iconPng, 1024, 1024, tmpRoot, true);

      // 像素级校验：透明外角、方砖中心不透明、酸柠面积占比 < 8%
      const decoded = decodeRgbaPng(fs.readFileSync(iconPng));
      if (decoded) {
        const at = (x, y) => (y * decoded.width + x) * 4;
        const cornerAlpha = decoded.pixels[at(4, 4) + 3];
        const centerAlpha = decoded.pixels[at(512, 512) + 3];
        if (cornerAlpha !== 0 || centerAlpha !== 255) {
          throw new Error(
            `icon.png 透明度校验失败: 外角 alpha=${cornerAlpha}, 中心 alpha=${centerAlpha}`
          );
        }
        let limeCount = 0;
        const p = decoded.pixels;
        for (let i = 0; i < p.length; i += 4) {
          if (p[i] > 165 && p[i] < 248 && p[i + 1] > 205 && p[i + 2] < 115 && p[i + 3] > 200) {
            limeCount++;
          }
        }
        const limeRatio = limeCount / (decoded.width * decoded.height);
        console.log(
          `      透明背景校验通过；酸柠强调色像素占比 ${(limeRatio * 100).toFixed(2)}%（上限 8%）`
        );
        if (limeRatio >= 0.08) {
          throw new Error(`酸柠色面积超标: ${(limeRatio * 100).toFixed(2)}% >= 8%`);
        }
      }

      console.log('[2/3] sips + iconutil 生成完整 iconset 与 icon.icns ...');
      const icnsCount = buildIconset(iconPng, iconIcns, tmpRoot);

      console.log('[3/3] 纯 Node 拼装多尺寸 icon.ico ...');
      const icoEntries = buildIco(iconPng, iconIco, tmpRoot);

      report.push(
        { path: 'build/icon.svg', detail: '矢量母版 1024×1024 viewBox', bytes: assertFile(iconSvg) },
        { path: 'build/icon.png', detail: '1024×1024 RGBA（透明背景）', bytes: assertFile(iconPng) },
        { path: 'build/icon.icns', detail: `macOS iconset（回读 ${icnsCount} 个 PNG）`, bytes: assertFile(iconIcns) },
        { path: 'build/icon.ico', detail: `Windows ICO（${ICO_SIZES.join('/')}，共 ${icoEntries} 项 PNG）`, bytes: assertFile(iconIco) }
      );
    }

    if (!only || only === 'social') {
      const socialSvg = path.join(BUILD_DIR, 'social-preview.svg');
      const socialPng = path.join(BUILD_DIR, 'social-preview.png');
      console.log('Chrome 渲染 1280×640 social-preview.png ...');
      if (!fs.existsSync(socialSvg)) {
        throw new Error(`缺少社交卡片母版: ${socialSvg}`);
      }
      renderSvgWithChrome(socialSvg, socialPng, 1280, 640, tmpRoot, false);
      report.push(
        { path: 'build/social-preview.svg', detail: '矢量社交卡片 1280×640 viewBox', bytes: assertFile(socialSvg) },
        { path: 'build/social-preview.png', detail: '1280×640 RGBA', bytes: assertFile(socialPng) }
      );
    }
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }

  console.log('\n构建完成，产物清单：');
  for (const item of report) {
    console.log(`  ✓ ${item.path.padEnd(28)} ${item.detail.padEnd(38)} ${formatBytes(item.bytes)}`);
  }
}

main();
