/**
 * S06 服饰与场景装置 — 程序化贴图库
 *
 * 全部为本地 Canvas 生成，无外部图片依赖。
 * 缓存策略：模块级 Map 持有不可变 CanvasTexture（wrap = Repeat, repeat = 1,1），
 * 各表面所需的物理平铺密度通过 scaleUVs 烘进几何体 UV，避免共享纹理被改写 repeat。
 */

import * as THREE from 'three';
import { fbm2, noise2 } from './utils';

const cache = new Map<string, THREE.CanvasTexture>();

function makeCanvas(size: number, height = size): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  return { canvas, ctx };
}

function toTexture(key: string, canvas: HTMLCanvasElement, srgb: boolean, anisotropy = 4): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  cache.set(key, tex);
  return tex;
}

function cached(key: string, build: () => HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture {
  const hit = cache.get(key);
  if (hit) return hit;
  return toTexture(key, build(), srgb);
}

/** 把几何体 UV 按物理尺寸缩放，使 repeat=(1,1) 的共享贴图呈现正确密度 */
export function scaleUVs(geo: THREE.BufferGeometry, su: number, sv: number): THREE.BufferGeometry {
  const uv = geo.getAttribute('uv');
  if (!uv) return geo;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  }
  uv.needsUpdate = true;
  return geo;
}

// ───────────────────────── 织物 / 罗纹 / 水洗 ─────────────────────────

/** 卫衣抓绒面料：细密斜纹 + 微绒噪点（以白色为基底，靠 color 染色） */
export function fleeceTexture(): THREE.CanvasTexture {
  return cached(
    'fleece-color',
    () => {
      const size = 256;
      const { canvas, ctx } = makeCanvas(size);
      const img = ctx.createImageData(size, size);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const i = (y * size + x) * 4;
          // 斜向针织纹路
          const twill = Math.sin((x + y * 1.0) * 0.9) * 0.5 + 0.5;
          const cross = Math.sin((x - y * 1.0) * 0.55) * 0.5 + 0.5;
          const grain = noise2(x * 0.55, y * 0.55);
          const v = 232 + twill * 9 + cross * 5 + grain * 9;
          img.data[i] = v;
          img.data[i + 1] = v;
          img.data[i + 2] = v;
          img.data[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      return canvas;
    },
    true,
  );
}

/** 织物凹凸（法线替代：bumpMap），细密线圈起伏 */
export function fabricBumpTexture(): THREE.CanvasTexture {
  return cached(
    'fabric-bump',
    () => {
      const size = 256;
      const { canvas, ctx } = makeCanvas(size);
      const img = ctx.createImageData(size, size);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const i = (y * size + x) * 4;
          const loop = Math.sin(x * 1.35) * Math.cos(y * 1.35);
          const n = fbm2(x * 0.22, y * 0.22, 3);
          const v = 128 + loop * 46 + n * 40;
          img.data[i] = v;
          img.data[i + 1] = v;
          img.data[i + 2] = v;
          img.data[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      return canvas;
    },
    false,
  );
}

/** 罗纹针织（袖口 / 下摆 / 领口）：竖向细密棱纹 */
export function ribKnitBumpTexture(): THREE.CanvasTexture {
  return cached(
    'rib-bump',
    () => {
      const size = 128;
      const { canvas, ctx } = makeCanvas(size);
      const img = ctx.createImageData(size, size);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const i = (y * size + x) * 4;
          const rib = Math.sin((x / size) * Math.PI * 2 * 16);
          const purl = Math.sin((y / size) * Math.PI * 2 * 32) * 0.18;
          const v = 128 + rib * 92 + purl * 40;
          img.data[i] = v;
          img.data[i + 1] = v;
          img.data[i + 2] = v;
          img.data[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      return canvas;
    },
    false,
  );
}

/**
 * 水洗做旧褪色图（量化到 0..10 档，避免拖动滑块频繁重建）。
 * 以接近白色为基底，云状褪色区更亮、缝边与褶皱处保留原色更深。
 */
export function washFadeTexture(wash: number): THREE.CanvasTexture {
  const level = Math.round(Math.max(0, Math.min(1, wash)) * 10);
  return cached(
    `wash-${level}`,
    () => {
      const size = 256;
      const { canvas, ctx } = makeCanvas(size);
      const strength = level / 10;
      const img = ctx.createImageData(size, size);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const i = (y * size + x) * 4;
          const cloud = fbm2(x * 0.018, y * 0.018, 4);
          const streak = fbm2(x * 0.06, y * 0.012, 2);
          const speck = noise2(x * 0.7, y * 0.7) > 0.86 ? 1 : 0;
          const fade = (cloud * 0.55 + streak * 0.35) * strength;
          const v = Math.max(150, Math.min(255, 226 + fade * 42 + speck * 26 * strength));
          img.data[i] = v;
          img.data[i + 1] = v;
          img.data[i + 2] = v;
          img.data[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      return canvas;
    },
    true,
  );
}

/** 虚线压线 alphaMap（沿 U 方向交替，配合 TubeGeometry 长度方向使用） */
export function stitchDashTexture(): THREE.CanvasTexture {
  return cached(
    'stitch-dash',
    () => {
      const { canvas, ctx } = makeCanvas(64, 8);
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, 64, 8);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(6, 0, 34, 8);
      return canvas;
    },
    false,
  );
}

/** 帽檐六道同心车线凹凸贴图 */
export function brimStitchBumpTexture(): THREE.CanvasTexture {
  return cached(
    'brim-stitch',
    () => {
      const size = 256;
      const { canvas, ctx } = makeCanvas(size);
      ctx.fillStyle = '#9a9a9a';
      ctx.fillRect(0, 0, size, size);
      const img = ctx.getImageData(0, 0, size, size);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const i = (y * size + x) * 4;
          // v 方向 6 道压线
          const row = (y / size) * 7.2;
          const dist = Math.abs(row - Math.round(row));
          const dash = Math.sin((x / size) * Math.PI * 2 * 46) > -0.15 ? 1 : 0.2;
          const groove = dist < 0.08 ? dash : 0;
          const twill = Math.sin((x + y) * 0.85) * 14;
          const v = 150 + twill - groove * 90;
          img.data[i] = v;
          img.data[i + 1] = v;
          img.data[i + 2] = v;
          img.data[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      return canvas;
    },
    false,
  );
}

/** 卡纸纤维（吊牌） */
export function cardstockBumpTexture(): THREE.CanvasTexture {
  return cached(
    'cardstock-bump',
    () => {
      const size = 256;
      const { canvas, ctx } = makeCanvas(size);
      const img = ctx.createImageData(size, size);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const i = (y * size + x) * 4;
          const fiber = fbm2(x * 0.35, y * 0.09, 3) * 0.6 + fbm2(x * 0.09, y * 0.35, 2) * 0.4;
          const speck = noise2(x * 0.9, y * 0.9) * 0.3;
          const v = 128 + fiber * 44 + speck * 26;
          img.data[i] = v;
          img.data[i + 1] = v;
          img.data[i + 2] = v;
          img.data[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      return canvas;
    },
    false,
  );
}

// ───────────────────────── 陶土 / 石材 / 沙 ─────────────────────────

/** 素白陶土微粒（极细腻，保留大面积纯净） */
export function clayBumpTexture(): THREE.CanvasTexture {
  return cached(
    'clay-bump',
    () => {
      const size = 256;
      const { canvas, ctx } = makeCanvas(size);
      const img = ctx.createImageData(size, size);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const i = (y * size + x) * 4;
          const soft = fbm2(x * 0.03, y * 0.03, 3);
          const grit = noise2(x * 0.85, y * 0.85);
          const v = 128 + soft * 34 + (grit - 0.5) * 22;
          img.data[i] = v;
          img.data[i + 1] = v;
          img.data[i + 2] = v;
          img.data[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      return canvas;
    },
    false,
  );
}

/** 水磨石碎骨料（暖灰基底 + 多色石屑） */
export function terrazzoTexture(): THREE.CanvasTexture {
  return cached(
    'terrazzo-color',
    () => {
      const size = 512;
      const { canvas, ctx } = makeCanvas(size);
      ctx.fillStyle = '#cfc9c0';
      ctx.fillRect(0, 0, size, size);

      // 细雾底纹
      const img = ctx.getImageData(0, 0, size, size);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const i = (y * size + x) * 4;
          const n = (noise2(x * 0.4, y * 0.4) - 0.5) * 18;
          img.data[i] += n;
          img.data[i + 1] += n;
          img.data[i + 2] += n;
        }
      }
      ctx.putImageData(img, 0, 0);

      const palette = ['#8f877d', '#5d5852', '#e8e2d7', '#b49a83', '#7b8580', '#3d3b39', '#d6c3ae'];
      // 确定性伪随机
      let seed = 20261226;
      const rnd = () => {
        seed = (seed * 1664525 + 1013904223) % 4294967296;
        return seed / 4294967296;
      };
      const chips = 420;
      for (let c = 0; c < chips; c++) {
        const cx = rnd() * size;
        const cy = rnd() * size;
        const r = 2 + rnd() * rnd() * 13;
        const sides = 4 + Math.floor(rnd() * 4);
        ctx.fillStyle = palette[Math.floor(rnd() * palette.length)];
        ctx.globalAlpha = 0.72 + rnd() * 0.28;
        // 在 3×3 邻域重复绘制，保证四方连续
        for (let ox = -1; ox <= 1; ox++) {
          for (let oy = -1; oy <= 1; oy++) {
            const px = cx + ox * size;
            const py = cy + oy * size;
            if (px < -20 || px > size + 20 || py < -20 || py > size + 20) continue;
            ctx.beginPath();
            for (let s = 0; s < sides; s++) {
              const a = (s / sides) * Math.PI * 2 + rnd() * 0.35;
              const rr = r * (0.62 + rnd() * 0.55);
              const vx = px + Math.cos(a) * rr;
              const vy = py + Math.sin(a) * rr;
              if (s === 0) ctx.moveTo(vx, vy);
              else ctx.lineTo(vx, vy);
            }
            ctx.closePath();
            ctx.fill();
          }
        }
      }
      ctx.globalAlpha = 1;
      return canvas;
    },
    true,
  );
}

/** 清水混凝土（气孔 + 模板云纹） */
export function concreteTexture(): THREE.CanvasTexture {
  return cached(
    'concrete-color',
    () => {
      const size = 512;
      const { canvas, ctx } = makeCanvas(size);
      const img = ctx.createImageData(size, size);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const i = (y * size + x) * 4;
          const cloud = fbm2(x * 0.012, y * 0.012, 4);
          const fine = noise2(x * 0.65, y * 0.65) - 0.5;
          const pore = noise2(x * 0.32 + 11, y * 0.32 - 7) > 0.9 ? -38 : 0;
          const base = 158 + cloud * 30 + fine * 16 + pore;
          img.data[i] = base;
          img.data[i + 1] = base - 1;
          img.data[i + 2] = base - 4;
          img.data[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      return canvas;
    },
    true,
  );
}

/** 米黄洞石（横向条带 + 溶蚀孔洞） */
export function travertineTexture(): THREE.CanvasTexture {
  return cached(
    'travertine-color',
    () => {
      const size = 512;
      const { canvas, ctx } = makeCanvas(size);
      const img = ctx.createImageData(size, size);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const i = (y * size + x) * 4;
          const warp = fbm2(x * 0.01, y * 0.03, 3) * 18;
          const band = Math.sin((y + warp) * 0.11) * 0.5 + 0.5;
          const vein = Math.pow(band, 3);
          const pitNoise = noise2(x * 0.07, y * 0.42);
          const pit = pitNoise > 0.84 ? (pitNoise - 0.84) * 260 : 0;
          const r = 222 - vein * 22 - pit;
          const g = 206 - vein * 26 - pit * 1.05;
          const b = 178 - vein * 30 - pit * 1.1;
          img.data[i] = r;
          img.data[i + 1] = g;
          img.data[i + 2] = b;
          img.data[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      return canvas;
    },
    true,
  );
}

/** 黑玄武岩（深灰近黑 + 细微矿物晶体） */
export function basaltTexture(): THREE.CanvasTexture {
  return cached(
    'basalt-color',
    () => {
      const size = 512;
      const { canvas, ctx } = makeCanvas(size);
      const img = ctx.createImageData(size, size);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const i = (y * size + x) * 4;
          const cloud = fbm2(x * 0.02, y * 0.02, 3);
          const crystal = noise2(x * 0.95, y * 0.95);
          const spark = crystal > 0.93 ? 34 : 0;
          const base = 44 + cloud * 12 + (crystal - 0.5) * 14 + spark;
          img.data[i] = base;
          img.data[i + 1] = base + 1;
          img.data[i + 2] = base + 4;
          img.data[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      return canvas;
    },
    true,
  );
}

/** 石材通用粗糙度 / 凹凸 */
export function stoneBumpTexture(): THREE.CanvasTexture {
  return cached(
    'stone-bump',
    () => {
      const size = 256;
      const { canvas, ctx } = makeCanvas(size);
      const img = ctx.createImageData(size, size);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const i = (y * size + x) * 4;
          const rough = fbm2(x * 0.09, y * 0.09, 4);
          const grit = noise2(x * 0.8, y * 0.8) - 0.5;
          const v = 128 + rough * 66 + grit * 36;
          img.data[i] = v;
          img.data[i + 1] = v;
          img.data[i + 2] = v;
          img.data[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      return canvas;
    },
    false,
  );
}

/** 细沙颗粒凹凸 */
export function sandBumpTexture(): THREE.CanvasTexture {
  return cached(
    'sand-bump',
    () => {
      const size = 256;
      const { canvas, ctx } = makeCanvas(size);
      const img = ctx.createImageData(size, size);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const i = (y * size + x) * 4;
          const grain = noise2(x * 1.1, y * 1.1) - 0.5;
          const drift = fbm2(x * 0.04, y * 0.14, 2);
          const v = 128 + grain * 54 + drift * 34;
          img.data[i] = v;
          img.data[i + 1] = v;
          img.data[i + 2] = v;
          img.data[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      return canvas;
    },
    false,
  );
}

// ───────────────────────── 画廊墙面 / 地面 ─────────────────────────

/**
 * 小方瓷砖墙（参考 06-gallery-y2k_02：竖向长方砖 + 深色细缝）
 * 一张贴图含 4 列 × 4 行砖，砖体留白，由材质 color 染色。
 */
export function tileWallTexture(): THREE.CanvasTexture {
  return cached(
    'tile-wall-color',
    () => {
      const size = 512;
      const { canvas, ctx } = makeCanvas(size);
      // 砖缝底色（深灰）
      ctx.fillStyle = '#4a4844';
      ctx.fillRect(0, 0, size, size);
      const cols = 4;
      const rows = 4;
      const cw = size / cols;
      const ch = size / rows;
      const grout = 4;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const tint = 236 + Math.round((noise2(c * 3.7, r * 5.1) - 0.5) * 14);
          ctx.fillStyle = `rgb(${tint},${tint - 1},${tint - 3})`;
          ctx.fillRect(c * cw + grout / 2, r * ch + grout / 2, cw - grout, ch - grout);
          // 砖面微拱高光
          const grad = ctx.createLinearGradient(c * cw, r * ch, c * cw + cw, r * ch + ch);
          grad.addColorStop(0, 'rgba(255,255,255,0.10)');
          grad.addColorStop(0.5, 'rgba(255,255,255,0)');
          grad.addColorStop(1, 'rgba(0,0,0,0.06)');
          ctx.fillStyle = grad;
          ctx.fillRect(c * cw + grout / 2, r * ch + grout / 2, cw - grout, ch - grout);
        }
      }
      return canvas;
    },
    true,
  );
}

export function tileWallBumpTexture(): THREE.CanvasTexture {
  return cached(
    'tile-wall-bump',
    () => {
      const size = 256;
      const { canvas, ctx } = makeCanvas(size);
      ctx.fillStyle = '#181818';
      ctx.fillRect(0, 0, size, size);
      const cw = size / 4;
      const ch = size / 4;
      const grout = 2;
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
          const grad = ctx.createRadialGradient(
            c * cw + cw / 2,
            r * ch + ch / 2,
            2,
            c * cw + cw / 2,
            r * ch + ch / 2,
            cw * 0.75,
          );
          grad.addColorStop(0, '#e6e6e6');
          grad.addColorStop(1, '#b4b4b4');
          ctx.fillStyle = grad;
          ctx.fillRect(c * cw + grout, r * ch + grout, cw - grout * 2, ch - grout * 2);
        }
      }
      return canvas;
    },
    false,
  );
}

/** 微水泥（抹刀云纹，近白基底） */
export function microcementTexture(): THREE.CanvasTexture {
  return cached(
    'microcement-color',
    () => {
      const size = 512;
      const { canvas, ctx } = makeCanvas(size);
      const img = ctx.createImageData(size, size);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const i = (y * size + x) * 4;
          const trowel = fbm2(x * 0.008, y * 0.02, 4);
          const fine = noise2(x * 0.5, y * 0.5) - 0.5;
          const v = 228 + trowel * 22 + fine * 8;
          img.data[i] = v;
          img.data[i + 1] = v - 1;
          img.data[i + 2] = v - 3;
          img.data[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      return canvas;
    },
    true,
  );
}

/** 乳胶漆（极细橘皮滚筒纹） */
export function paintBumpTexture(): THREE.CanvasTexture {
  return cached(
    'paint-bump',
    () => {
      const size = 256;
      const { canvas, ctx } = makeCanvas(size);
      const img = ctx.createImageData(size, size);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const i = (y * size + x) * 4;
          const peel = noise2(x * 0.45, y * 0.45) - 0.5;
          const roller = fbm2(x * 0.05, y * 0.015, 2);
          const v = 128 + peel * 38 + roller * 20;
          img.data[i] = v;
          img.data[i + 1] = v;
          img.data[i + 2] = v;
          img.data[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      return canvas;
    },
    false,
  );
}

/** 橡木直拼地板（一张贴图含 6 块错缝木 plank） */
export function oakFloorTexture(): THREE.CanvasTexture {
  return cached(
    'oak-floor-color',
    () => {
      const size = 512;
      const { canvas, ctx } = makeCanvas(size);
      const planks = 6;
      const ph = size / planks;
      for (let p = 0; p < planks; p++) {
        const tone = 0.88 + noise2(p * 4.3, 1.7) * 0.22;
        const y0 = p * ph;
        const img = ctx.createImageData(size, Math.ceil(ph));
        for (let y = 0; y < img.height; y++) {
          for (let x = 0; x < size; x++) {
            const i = (y * size + x) * 4;
            const warp = fbm2(x * 0.006, (y0 + y) * 0.05, 3) * 26;
            const ring = Math.sin((y0 + y + warp) * 0.55) * 0.5 + 0.5;
            const fine = noise2(x * 0.08, (y0 + y) * 1.4) - 0.5;
            const k = tone * (0.92 + ring * 0.1 + fine * 0.08);
            img.data[i] = Math.min(255, 196 * k);
            img.data[i + 1] = Math.min(255, 158 * k);
            img.data[i + 2] = Math.min(255, 116 * k);
            img.data[i + 3] = 255;
          }
        }
        ctx.putImageData(img, 0, Math.round(y0));
        // plank 之间的细缝 + 错缝端头
        ctx.fillStyle = 'rgba(58,40,26,0.55)';
        ctx.fillRect(0, Math.round(y0), size, 1.5);
        const jointX = ((p * 197 + 83) % size);
        ctx.fillRect(jointX, Math.round(y0), 1.5, ph);
        ctx.fillRect((jointX + size / 2) % size, Math.round(y0), 1.5, ph);
      }
      return canvas;
    },
    true,
  );
}
