#!/usr/bin/env node
/**
 * Vitrine · 范样橱窗 — 命令行批量渲染工具
 *
 * 用法：
 *   node cli/vitrine-render.mjs --project <file.vitrine.json> --out <dir> \
 *     [--sizes 16:9,1:1,9:16] [--format png|mp4] [--long-edge 2160] [--fps 30]
 *
 * 工作原理：
 *   1. 校验工程文件与构建产物（dist/index.html、dist-electron/main.js）；
 *   2. 生成一份临时「渲染任务单」JSON；
 *   3. 用 child_process.spawn 启动本机 node_modules/electron，加载已构建的应用，
 *      通过命令行参数、环境变量与 `?cli=1` 查询参数告知渲染层进入无头批量模式；
 *   4. 渲染层按任务单逐项切换画幅并调用 src/export 管线落盘，写回结果 JSON 后退出；
 *   5. CLI 汇总输出清单并清理临时文件。
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

export const SUPPORTED_ASPECTS = ['auto', '16:9', '9:16', '1:1', '4:5', '3:4', '21:9', '4:3'];
export const SUPPORTED_FORMATS = ['png', 'jpg', 'jpeg', 'webp', 'mp4', 'webm', 'gif'];

const IMAGE_FORMATS = new Set(['png', 'jpg', 'jpeg', 'webp']);
const VIDEO_FORMATS = new Set(['mp4', 'webm', 'gif']);

const MAX_LONG_EDGE = 4096;
const MIN_LONG_EDGE = 16;

const EXT_BY_FORMAT = {
  png: 'png',
  jpg: 'jpg',
  jpeg: 'jpg',
  webp: 'webp',
  mp4: 'mp4',
  webm: 'webm',
  gif: 'gif',
};

const USAGE = `Vitrine · 范样橱窗 命令行批量渲染

用法：
  node cli/vitrine-render.mjs --project <工程文件.vitrine.json> --out <输出目录> [选项]

必填参数：
  --project, -p <path>     工程文件路径（.vitrine.json，兼容旧版 .artfan.json）
  --out, -o <dir>          输出目录（不存在会自动创建）

可选参数：
  --sizes, -s <list>       逗号分隔的画幅列表，默认 16:9,1:1,9:16,4:5
                           可选值：${SUPPORTED_ASPECTS.join(' / ')}
  --format, -f <fmt>       输出格式，默认 png
                           可选值：${SUPPORTED_FORMATS.join(' / ')}
  --long-edge <px>         导出长边像素，默认 2160（范围 ${MIN_LONG_EDGE}~${MAX_LONG_EDGE}，强制偶数）
  --fps <n>                视频帧率，默认 30（仅 mp4 / webm / gif 生效；gif 上限 15）
  --quality <0..1>         质量系数，默认 0.92（仅 jpeg / webp / mp4 / webm 生效）
  --transparent            保留透明背景（png / webp / webm(VP9 alpha) / gif 支持）
  --name <prefix>          输出文件名前缀，默认使用工程名
  --timeout <sec>          超时时间（秒），默认图片 300、视频 900
  --json                   以 JSON 格式输出结果摘要（便于脚本集成）
  --dry-run                仅校验参数并打印渲染计划，不启动 Electron
  --help, -h               显示本帮助

示例：
  # 一张图出全套社媒尺寸 PNG
  node cli/vitrine-render.mjs -p ./demo.vitrine.json -o ./out

  # 兼容旧工程扩展名
  node cli/vitrine-render.mjs -p ./demo.artfan.json -o ./out

  # 出 9:16 与 16:9 的 30fps MP4 动画
  node cli/vitrine-render.mjs -p ./demo.vitrine.json -o ./out --sizes 9:16,16:9 --format mp4 --long-edge 2160 --fps 30
`;

class CliError extends Error {
  constructor(message, exitCode = 1) {
    super(message);
    this.name = 'CliError';
    this.exitCode = exitCode;
  }
}

/** 解析命令行参数（支持 --key value 与 --key=value 两种写法） */
export function parseArgs(argv) {
  const opts = {
    project: '',
    out: '',
    sizes: ['16:9', '1:1', '9:16', '4:5'],
    format: 'png',
    longEdge: 2160,
    fps: 30,
    quality: 0.92,
    transparent: false,
    name: '',
    timeout: 0,
    json: false,
    dryRun: false,
    help: false,
  };

  const takeValue = (flag, inlineValue, next, indexRef) => {
    if (inlineValue !== undefined) return inlineValue;
    if (next === undefined || next.startsWith('--')) {
      throw new CliError(`参数 ${flag} 缺少取值，请使用 --help 查看用法`);
    }
    indexRef.i += 1;
    return next;
  };

  const indexRef = { i: 0 };
  for (indexRef.i = 0; indexRef.i < argv.length; indexRef.i++) {
    const raw = argv[indexRef.i];
    const eq = raw.indexOf('=');
    const flag = eq > 0 ? raw.slice(0, eq) : raw;
    const inline = eq > 0 ? raw.slice(eq + 1) : undefined;
    const next = argv[indexRef.i + 1];

    switch (flag) {
      case '-h':
      case '--help':
        opts.help = true;
        break;
      case '-p':
      case '--project':
        opts.project = takeValue(flag, inline, next, indexRef);
        break;
      case '-o':
      case '--out':
        opts.out = takeValue(flag, inline, next, indexRef);
        break;
      case '-s':
      case '--sizes':
        opts.sizes = takeValue(flag, inline, next, indexRef)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        break;
      case '-f':
      case '--format':
        opts.format = takeValue(flag, inline, next, indexRef).toLowerCase();
        break;
      case '--long-edge':
      case '--longEdge':
        opts.longEdge = Number(takeValue(flag, inline, next, indexRef));
        break;
      case '--fps':
        opts.fps = Number(takeValue(flag, inline, next, indexRef));
        break;
      case '--quality':
        opts.quality = Number(takeValue(flag, inline, next, indexRef));
        break;
      case '--transparent':
        opts.transparent = true;
        break;
      case '--name':
        opts.name = takeValue(flag, inline, next, indexRef);
        break;
      case '--timeout':
        opts.timeout = Number(takeValue(flag, inline, next, indexRef));
        break;
      case '--json':
        opts.json = true;
        break;
      case '--dry-run':
        opts.dryRun = true;
        break;
      default:
        throw new CliError(`未知参数：${raw}，请使用 --help 查看用法`);
    }
  }

  return opts;
}

/** 与 src/export/sizing.ts 保持一致的偶数尺寸计算（用于渲染计划预览） */
export function computeExportSize(longEdge, aspect, viewportW = 1920, viewportH = 1080) {
  const toEven = (v) => {
    const even = Math.round(v / 2) * 2;
    const clamped = Math.min(MAX_LONG_EDGE, Math.max(2, even));
    return clamped % 2 === 0 ? clamped : clamped - 1;
  };
  const safeEdge = Math.min(MAX_LONG_EDGE, Math.max(2, Number.isFinite(longEdge) ? longEdge : 1920));
  let ratio;
  if (aspect === 'auto') {
    ratio = viewportW > 0 && viewportH > 0 ? viewportW / viewportH : 16 / 9;
  } else {
    const [w, h] = aspect.split(':').map(Number);
    ratio = w > 0 && h > 0 ? w / h : 16 / 9;
  }
  const rawW = ratio >= 1 ? safeEdge : safeEdge * ratio;
  const rawH = ratio >= 1 ? safeEdge / ratio : safeEdge;
  return { width: toEven(rawW), height: toEven(rawH) };
}

function sanitizeFilePart(input, fallback) {
  const cleaned = String(input ?? '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .trim()
    .replace(/\.+$/, '');
  return cleaned || fallback;
}

/** 校验参数并读取工程文件，返回规范化后的渲染配置 */
export function validateOptions(opts, cwd = process.cwd()) {
  if (!opts.project) throw new CliError('缺少必填参数 --project <工程文件.vitrine.json>（兼容 .artfan.json）');
  if (!opts.out) throw new CliError('缺少必填参数 --out <输出目录>');

  const projectPath = path.resolve(cwd, opts.project);
  if (!fs.existsSync(projectPath)) {
    throw new CliError(`工程文件不存在：${projectPath}`);
  }

  let doc;
  try {
    doc = JSON.parse(fs.readFileSync(projectPath, 'utf8'));
  } catch (err) {
    throw new CliError(`工程文件不是合法的 JSON：${projectPath}\n  ${err.message}`);
  }
  if (!doc || typeof doc !== 'object' || doc.version !== 1 || typeof doc.scene !== 'object') {
    throw new CliError(`工程文件格式不受支持（需要 version: 1 且包含 scene 字段）：${projectPath}`);
  }

  if (!opts.sizes.length) {
    throw new CliError('--sizes 不能为空，至少指定一个画幅，例如 --sizes 16:9,1:1');
  }
  for (const size of opts.sizes) {
    if (!SUPPORTED_ASPECTS.includes(size)) {
      throw new CliError(`不支持的画幅「${size}」，可选值：${SUPPORTED_ASPECTS.join(' / ')}`);
    }
  }

  if (!SUPPORTED_FORMATS.includes(opts.format)) {
    throw new CliError(`不支持的格式「${opts.format}」，可选值：${SUPPORTED_FORMATS.join(' / ')}`);
  }

  if (!Number.isFinite(opts.longEdge) || opts.longEdge < MIN_LONG_EDGE || opts.longEdge > MAX_LONG_EDGE) {
    throw new CliError(`--long-edge 必须在 ${MIN_LONG_EDGE}~${MAX_LONG_EDGE} 之间，当前为：${opts.longEdge}`);
  }

  const isVideo = VIDEO_FORMATS.has(opts.format);
  if (isVideo && (!Number.isFinite(opts.fps) || opts.fps < 1 || opts.fps > 60)) {
    throw new CliError(`--fps 必须在 1~60 之间，当前为：${opts.fps}`);
  }

  if (!Number.isFinite(opts.quality) || opts.quality < 0 || opts.quality > 1) {
    throw new CliError(`--quality 必须在 0~1 之间，当前为：${opts.quality}`);
  }

  if (opts.transparent && (opts.format === 'jpg' || opts.format === 'jpeg' || opts.format === 'mp4')) {
    process.stderr.write(
      `提示：${opts.format.toUpperCase()} 不支持透明通道，将自动铺设场景底色。\n`,
    );
  }

  const outDir = path.resolve(cwd, opts.out);
  const docExport = doc.export && typeof doc.export === 'object' ? doc.export : {};
  const baseName = sanitizeFilePart(
    opts.name ||
      doc.name ||
      path.basename(projectPath).replace(/\.(?:vitrine|artfan)\.json$|\.json$/i, ''),
    'vitrine-mockup',
  );

  const imageFormat = IMAGE_FORMATS.has(opts.format)
    ? opts.format === 'jpg'
      ? 'jpeg'
      : opts.format
    : docExport.imageFormat || 'png';

  const tasks = opts.sizes.map((aspect, index) => {
    const ext = EXT_BY_FORMAT[opts.format];
    const suffix = aspect.replace(':', 'x');
    const { width, height } = computeExportSize(opts.longEdge, aspect);
    return {
      index,
      aspect,
      width,
      height,
      fileName: `${baseName}-${suffix}.${ext}`,
      settings: {
        kind: isVideo ? 'video' : 'image',
        imageFormat,
        videoFormat: isVideo ? opts.format : docExport.videoFormat || 'mp4',
        longEdge: opts.longEdge,
        fps: isVideo ? Math.round(opts.fps) : docExport.fps || 30,
        quality: opts.quality,
        transparent: Boolean(opts.transparent),
        fileName: `${baseName}-${suffix}.${ext}`,
      },
    };
  });

  const timeoutSec =
    Number.isFinite(opts.timeout) && opts.timeout > 0 ? opts.timeout : isVideo ? 900 : 300;

  return {
    projectPath,
    outDir,
    format: opts.format,
    isVideo,
    tasks,
    timeoutSec,
    json: Boolean(opts.json),
    dryRun: Boolean(opts.dryRun),
  };
}

/** 检查应用是否已构建（dist/ 与 dist-electron/main.js） */
export function checkBuildArtifacts(rootDir = PROJECT_ROOT) {
  const rendererEntry = path.join(rootDir, 'dist', 'index.html');
  const mainEntry = path.join(rootDir, 'dist-electron', 'main.js');
  const missing = [];
  if (!fs.existsSync(rendererEntry)) missing.push('dist/index.html');
  if (!fs.existsSync(mainEntry)) missing.push('dist-electron/main.js');
  return { ok: missing.length === 0, missing, rendererEntry, mainEntry };
}

/** 安全解析本机 Electron 可执行文件路径（不触发自动下载） */
async function resolveElectronBinary(rootDir = PROJECT_ROOT) {
  const electronDir = path.join(rootDir, 'node_modules', 'electron');
  const pathFile = path.join(electronDir, 'path.txt');
  if (!fs.existsSync(pathFile)) {
    throw new CliError(
      '未找到本机 Electron（缺少 node_modules/electron/path.txt）。\n请先在项目根目录运行 npm install 安装依赖。',
      2,
    );
  }
  const rel = fs.readFileSync(pathFile, 'utf8').trim();
  const distDir = process.env.ELECTRON_OVERRIDE_DIST_PATH || path.join(electronDir, 'dist');
  const bin = path.join(distDir, rel || 'electron');
  if (!fs.existsSync(bin)) {
    throw new CliError(
      `未找到 Electron 可执行文件：${bin}\n请先在项目根目录运行 npm install 重新安装 Electron。`,
      2,
    );
  }
  // 二次确认：优先使用官方 electron 包导出，若异常则回退到上面算出的路径
  try {
    const mod = await import('electron');
    if (typeof mod.default === 'string' && fs.existsSync(mod.default)) return mod.default;
  } catch {
    // 忽略，使用回退路径
  }
  return bin;
}

/** 启动隐藏窗口 Electron 执行渲染任务单，并等待结果文件写回 */
async function runElectronJob(plan, electronBin) {
  const stamp = `${process.pid}-${Date.now()}`;
  const jobFile = path.join(os.tmpdir(), `vitrine-cli-job-${stamp}.json`);
  const resultFile = path.join(os.tmpdir(), `vitrine-cli-result-${stamp}.json`);
  const rendererQuery = `cli=1&job=${encodeURIComponent(jobFile)}&project=${encodeURIComponent(plan.projectPath)}`;

  fs.mkdirSync(plan.outDir, { recursive: true });
  fs.writeFileSync(
    jobFile,
    JSON.stringify(
      {
        version: 1,
        createdAt: new Date().toISOString(),
        projectPath: plan.projectPath,
        outDir: plan.outDir,
        resultFile,
        tasks: plan.tasks,
      },
      null,
      2,
    ),
    'utf8',
  );

  const args = [
    PROJECT_ROOT,
    '--vitrine-cli=1',
    `--vitrine-cli-job=${jobFile}`,
    `--vitrine-cli-result=${resultFile}`,
    '--vitrine-headless=1',
    // 隐藏窗口下必须关掉后台节流，否则 requestAnimationFrame 会被挂起、导出卡死
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
  ];

  const env = {
    ...process.env,
    VITRINE_CLI: '1',
    VITRINE_HEADLESS: '1',
    VITRINE_CLI_JOB: jobFile,
    VITRINE_CLI_RESULT: resultFile,
    VITRINE_CLI_PROJECT: plan.projectPath,
    VITRINE_CLI_OUT: plan.outDir,
    VITRINE_RENDERER_QUERY: rendererQuery,
  };

  if (process.platform === 'linux' && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) {
    process.stderr.write(
      '提示：当前 Linux 环境未检测到 DISPLAY，若 Electron 启动失败，请使用 xvfb-run -a 包裹本命令。\n',
    );
  }

  const cleanup = () => {
    for (const file of [jobFile, resultFile]) {
      try {
        if (fs.existsSync(file)) fs.unlinkSync(file);
      } catch {
        // 临时文件清理失败不影响主流程
      }
    }
  };

  return new Promise((resolve, reject) => {
    const child = spawn(electronBin, args, {
      cwd: PROJECT_ROOT,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stderrTail = '';
    let settled = false;

    const finish = (err, value) => {
      if (settled) return;
      settled = true;
      clearInterval(pollTimer);
      clearTimeout(timeoutTimer);
      cleanup();
      if (err) reject(err);
      else resolve(value);
    };

    child.stdout.on('data', (buf) => {
      const text = buf.toString('utf8');
      for (const line of text.split(/\r?\n/)) {
        if (!line.trim()) continue;
        if (line.includes('[vitrine-cli]')) {
          process.stdout.write(`${line}\n`);
        }
      }
    });

    child.stderr.on('data', (buf) => {
      stderrTail = (stderrTail + buf.toString('utf8')).slice(-4000);
    });

    child.on('error', (err) => {
      finish(new CliError(`无法启动 Electron：${err.message}`));
    });

    child.on('exit', (code, signal) => {
      if (fs.existsSync(resultFile)) {
        finish(null, readResultFile(resultFile, plan));
        return;
      }
      const reason = signal ? `信号 ${signal}` : `退出码 ${code}`;
      const detail = stderrTail.trim() ? `\nElectron 输出：\n${stderrTail.trim()}` : '';
      finish(
        new CliError(
          `渲染进程提前退出（${reason}），未产出结果文件。${detail}\n` +
            '请确认主进程已实现 ?cli=1 无头渲染模式（详见 cli/README.md）。',
        ),
      );
    });

    const pollTimer = setInterval(() => {
      if (!fs.existsSync(resultFile)) return;
      try {
        const result = readResultFile(resultFile, plan);
        try {
          child.kill('SIGTERM');
        } catch {
          // 进程可能已自行退出
        }
        finish(null, result);
      } catch {
        // 结果文件可能正在写入，等待下一次轮询
      }
    }, 250);

    const timeoutTimer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        // 忽略
      }
      finish(
        new CliError(
          `渲染超时（超过 ${plan.timeoutSec} 秒）。可降低分辨率/帧率，或通过 --timeout 调大超时时间。`,
          124,
        ),
      );
    }, plan.timeoutSec * 1000);
  });
}

function readResultFile(resultFile, plan) {
  const raw = fs.readFileSync(resultFile, 'utf8');
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object') {
    throw new CliError('渲染结果文件格式异常');
  }
  if (parsed.ok === false) {
    throw new CliError(`渲染失败：${parsed.error || '未知错误'}`);
  }
  const outputs = Array.isArray(parsed.outputs) ? parsed.outputs : [];
  return {
    outputs: outputs.map((item) => ({
      ...item,
      exists: item.filePath ? fs.existsSync(item.filePath) : false,
    })),
    outDir: plan.outDir,
  };
}

function printPlan(plan) {
  const kindLabel = plan.isVideo ? `视频 (${plan.format.toUpperCase()})` : `图片 (${plan.format.toUpperCase()})`;
  process.stdout.write(`渲染计划：${kindLabel}\n`);
  process.stdout.write(`  工程文件：${plan.projectPath}\n`);
  process.stdout.write(`  输出目录：${plan.outDir}\n`);
  process.stdout.write(`  任务数量：${plan.tasks.length}\n`);
  for (const task of plan.tasks) {
    process.stdout.write(`    - ${task.aspect.padEnd(5)} ${task.width}×${task.height}  →  ${task.fileName}\n`);
  }
}

export async function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  if (opts.help) {
    process.stdout.write(USAGE);
    return 0;
  }

  const plan = validateOptions(opts);

  if (plan.dryRun) {
    const build = checkBuildArtifacts();
    if (plan.json) {
      process.stdout.write(`${JSON.stringify({ ...plan, build }, null, 2)}\n`);
    } else {
      printPlan(plan);
      if (!build.ok) {
        process.stdout.write(`\n注意：尚未检测到构建产物（${build.missing.join('、')}），正式渲染前请先运行 npm run build。\n`);
      }
    }
    return 0;
  }

  const build = checkBuildArtifacts();
  if (!build.ok) {
    throw new CliError(
      `未找到应用构建产物（缺少 ${build.missing.join('、')}）。\n` +
        '请先在项目根目录运行：npm run build\n' +
        '构建完成后再重新执行本命令。',
      2,
    );
  }

  const electronBin = await resolveElectronBinary();
  if (!plan.json) printPlan(plan);

  const startedAt = Date.now();
  const result = await runElectronJob(plan, electronBin);
  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);

  if (plan.json) {
    process.stdout.write(
      `${JSON.stringify({ ok: true, elapsedSec: Number(elapsedSec), ...result }, null, 2)}\n`,
    );
  } else {
    process.stdout.write(`\n渲染完成（耗时 ${elapsedSec}s），共 ${result.outputs.length} 个文件：\n`);
    for (const item of result.outputs) {
      const flag = item.exists ? '✓' : '!';
      process.stdout.write(`  ${flag} ${item.filePath}\n`);
    }
  }
  return 0;
}

const isDirectRun =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isDirectRun) {
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err) => {
      if (err instanceof CliError) {
        process.stderr.write(`错误：${err.message}\n`);
        process.exitCode = err.exitCode;
      } else {
        process.stderr.write(`未预期的错误：${err?.stack || err}\n`);
        process.exitCode = 1;
      }
    });
}
