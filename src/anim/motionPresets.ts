/**
 * 10 个一键运镜 / 动效预设（Vitrine · 范样橱窗出片质感核心）
 *
 * 设计原则：
 * - 每个 `build(state)` 都基于**当前场景真实值**（相机、对象 transform、环境光、文字层）计算关键帧，
 *   并且动画终点落回用户原本的构图，一键套用不破坏摆好的画面；
 * - 读不到对象 / 相机 / 文字层时优雅跳过（返回空数组或部分轨道），绝不抛错；
 * - 多对象场景自动做微错峰（stagger），单对象场景占满整段时长；
 * - 纯函数：不修改 `state`，返回全新轨道数组。
 *
 * 关于弧线运镜的实现说明：
 * `sampleTrack` 按契约对 Vec3 逐分量线性插值，若两点式环绕（0°→60°）只打首尾两帧，
 * 相机会沿弦线抄近路（中点半径缩水约 13%），破坏环绕感。因此 `orbit-slow` 与 `unfold-arc`
 * 把缓动**烘焙进弧线采样点**，段内用 `linear` 连接，既走出真圆弧又避免多段缓动叠加成顿挫。
 */

import type { AnimatablePath, EasingId, Keyframe, KeyframeTrack, Vec3 } from '@/types/scene';
import type { SceneStoreState } from '@/store/sceneStore';
import { getEasing } from './easings';
import {
  addVec3,
  clamp,
  cloneVec3,
  crossVec3,
  degToRad,
  isVec3,
  lengthVec3,
  lerpVec3,
  normalizeVec3,
  scaleVec3,
  subVec3,
} from './interpolate';
import { animPath } from './paths';
import { createAnimId } from './tracks';

export type MotionPresetId =
  | 'orbit-slow'
  | 'dolly-in'
  | 'float-up'
  | 'spin-reveal'
  | 'drop-bounce'
  | 'tilt-parallax'
  | 'hero-sweep'
  | 'unfold-arc'
  | 'focus-pull'
  | 'text-rise';

export interface MotionPreset {
  id: MotionPresetId;
  nameZh: string;
  blurb: string;
  /** 建议时间轴时长（秒），UI 套用时可一并 `patchTimeline({ duration })` */
  duration: number;
  build: (state: SceneStoreState) => KeyframeTrack[];
}

// ───────────────────────── 内部构造工具 ─────────────────────────

interface KfSeed {
  time: number;
  value: number | Vec3;
  easing: EasingId;
}

function makeTrack(path: AnimatablePath, label: string, seeds: KfSeed[]): KeyframeTrack {
  const keyframes: Keyframe[] = seeds.map((s) => ({
    id: createAnimId('kf'),
    time: s.time,
    value: isVec3(s.value) ? cloneVec3(s.value) : s.value,
    easing: s.easing,
  }));
  keyframes.sort((a, b) => a.time - b.time);
  return { id: createAnimId('trk'), path, label, keyframes };
}

/**
 * 计算错峰节奏：保证最后一个元素的结束时刻恰好不超过 `duration`，
 * 单元素时不错峰、占满整段时长。
 */
function computeStagger(
  count: number,
  duration: number,
  maxStagger: number,
): { stagger: number; moveDuration: number } {
  if (count <= 1) return { stagger: 0, moveDuration: duration };
  const stagger = Math.min(maxStagger, (duration * 0.3) / (count - 1));
  const moveDuration = Math.max(0.2, duration - stagger * (count - 1));
  return { stagger, moveDuration };
}

/** 绕世界 Y 轴旋转向量（与 Three.js 右手系一致） */
function rotateOffsetY(v: Vec3, deg: number): Vec3 {
  const rad = degToRad(deg);
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
}

/** 沿「目标点 → 相机」视线缩放机位距离：factor < 1 推近，> 1 后撤 */
function dollyAlongView(pos: Vec3, target: Vec3, factor: number): Vec3 {
  return [
    target[0] + (pos[0] - target[0]) * factor,
    target[1] + (pos[1] - target[1]) * factor,
    target[2] + (pos[2] - target[2]) * factor,
  ];
}

/** 相机局部右方向（forward × worldUp），保证任意机位下平移都垂直于视线 */
function cameraRight(pos: Vec3, target: Vec3): Vec3 {
  const forward = normalizeVec3(subVec3(target, pos), [0, 0, -1]);
  const right = crossVec3(forward, [0, 1, 0]);
  return normalizeVec3(right, [1, 0, 0]);
}

function readCamera(state: SceneStoreState): { position: Vec3; target: Vec3; focalLength: number } | null {
  const cam = state?.camera;
  if (!cam || !isVec3(cam.position) || !isVec3(cam.target)) return null;
  return {
    position: cloneVec3(cam.position),
    target: cloneVec3(cam.target),
    focalLength: Number.isFinite(cam.focalLength) ? cam.focalLength : 50,
  };
}

// ───────────────────────── 10 个预设 ─────────────────────────

const ORBIT_SLOW_DURATION = 4;
const DOLLY_IN_DURATION = 3.5;
const FLOAT_UP_DURATION = 2.4;
const SPIN_REVEAL_DURATION = 2.8;
const DROP_BOUNCE_DURATION = 2.2;
const TILT_PARALLAX_DURATION = 4;
const HERO_SWEEP_DURATION = 3.2;
const UNFOLD_ARC_DURATION = 3;
const FOCUS_PULL_DURATION = 5;
const TEXT_RISE_DURATION = 1.6;

export const MOTION_PRESETS: MotionPreset[] = [
  {
    id: 'orbit-slow',
    nameZh: '环绕慢推',
    blurb: '绕主体环行 60° 并轻推 14%，画廊级展示运镜',
    duration: ORBIT_SLOW_DURATION,
    build: (state) => {
      const cam = readCamera(state);
      if (!cam) return [];

      // 段数取 20：expoInOut 在 u∈[0.5-1/N, 0.5] 一段跨角最大（N=16 时达 17.4°），
      // 弦线会先内切再外飘（半径非单调，画面轻微呼吸抖动）。
      // 弦上单调的充要条件为 r0·cos(Δθ) ≥ r1；在 60° / 推近 14% 下 N≥20 方可使每段均严格单调
      // （N=20 中段 Δθ=15°，余量 1.0023），且等时间步长完整保留 expoInOut 两端缓动。
      const segments = 20;
      const orbitDeg = 60;
      const pushFactor = 0.86;
      const ease = getEasing('expoInOut');
      const offset = subVec3(cam.position, cam.target);

      const seeds: KfSeed[] = [];
      for (let i = 0; i <= segments; i++) {
        const u = i / segments;
        const k = ease(u);
        const rotated = rotateOffsetY(offset, orbitDeg * k);
        const dist = 1 + (pushFactor - 1) * k;
        seeds.push({
          time: u * ORBIT_SLOW_DURATION,
          value: [
            cam.target[0] + rotated[0] * dist,
            cam.target[1] + rotated[1] * dist,
            cam.target[2] + rotated[2] * dist,
          ],
          // 缓动已烘焙进采样点，段内保持线性以免多段 expoInOut 叠加成顿挫
          easing: 'linear',
        });
      }
      return [makeTrack(animPath.cameraPosition, '相机 · 位置', seeds)];
    },
  },

  {
    id: 'dolly-in',
    nameZh: '电影推进',
    blurb: '焦距 35→85mm 同步后撤机位，希区柯克滑动变焦压迫感',
    duration: DOLLY_IN_DURATION,
    build: (state) => {
      const cam = readCamera(state);
      if (!cam) return [];

      const startFocal = 35;
      const endFocal = 85;
      // 距离增幅略小于焦距增幅（≈1.99× vs 2.43×）：背景急剧压缩的同时主体微微前压
      const dollyFactor = Math.pow(endFocal / startFocal, 0.78);

      return [
        makeTrack(animPath.cameraPosition, '相机 · 位置', [
          { time: 0, value: cam.position, easing: 'expoInOut' },
          { time: DOLLY_IN_DURATION, value: dollyAlongView(cam.position, cam.target, dollyFactor), easing: 'expoInOut' },
        ]),
        makeTrack(animPath.cameraFocalLength, '相机 · 焦距', [
          { time: 0, value: startFocal, easing: 'expoInOut' },
          { time: DOLLY_IN_DURATION, value: endFocal, easing: 'expoInOut' },
        ]),
      ];
    },
  },

  {
    id: 'float-up',
    nameZh: '悬浮升起',
    blurb: '全体样机自下方 12cm 轻盈浮起，带微旋转归位',
    duration: FLOAT_UP_DURATION,
    build: (state) => {
      const objects = (state?.objects ?? []).filter(
        (o) => o && o.transform && isVec3(o.transform.position) && isVec3(o.transform.rotation),
      );
      if (objects.length === 0) return [];

      const { stagger, moveDuration } = computeStagger(objects.length, FLOAT_UP_DURATION, 0.12);
      const tracks: KeyframeTrack[] = [];

      for (let i = 0; i < objects.length; i++) {
        const o = objects[i];
        const t0 = i * stagger;
        const t1 = t0 + moveDuration;
        const [x, y, z] = o.transform.position;
        const [rx, ry, rz] = o.transform.rotation;
        const name = o.name || o.id;

        tracks.push(
          makeTrack(animPath.objectPosition(o.id), `${name} · 位置`, [
            { time: t0, value: [x, y - 12, z], easing: 'easeOut' },
            { time: t1, value: [x, y, z], easing: 'easeOut' },
          ]),
          makeTrack(animPath.objectRotation(o.id), `${name} · 旋转`, [
            { time: t0, value: [rx - 6, ry - 10, rz + 4], easing: 'easeOut' },
            { time: t1, value: [rx, ry, rz], easing: 'easeOut' },
          ]),
        );
      }
      return tracks;
    },
  },

  {
    id: 'spin-reveal',
    nameZh: '转身亮相',
    blurb: '样机自 -160° 带过冲甩正，相机同步轻推定格',
    duration: SPIN_REVEAL_DURATION,
    build: (state) => {
      const tracks: KeyframeTrack[] = [];
      const objects = (state?.objects ?? []).filter(
        (o) => o && o.transform && isVec3(o.transform.rotation),
      );

      if (objects.length > 0) {
        const { stagger, moveDuration } = computeStagger(objects.length, SPIN_REVEAL_DURATION, 0.14);
        for (let i = 0; i < objects.length; i++) {
          const o = objects[i];
          const t0 = i * stagger;
          const [rx, ry, rz] = o.transform.rotation;
          const name = o.name || o.id;
          tracks.push(
            makeTrack(animPath.objectRotation(o.id), `${name} · 旋转`, [
              { time: t0, value: [rx, ry - 160, rz], easing: 'overshoot' },
              { time: t0 + moveDuration, value: [rx, ry, rz], easing: 'overshoot' },
            ]),
          );
        }
      }

      const cam = readCamera(state);
      if (cam) {
        tracks.push(
          makeTrack(animPath.cameraPosition, '相机 · 位置', [
            { time: 0, value: cam.position, easing: 'expoOut' },
            { time: SPIN_REVEAL_DURATION, value: dollyAlongView(cam.position, cam.target, 0.88), easing: 'expoOut' },
          ]),
        );
      }
      return tracks;
    },
  },

  {
    id: 'drop-bounce',
    nameZh: '落台轻弹',
    blurb: '自上方 30cm 落到原位，三次衰减回弹有重量感',
    duration: DROP_BOUNCE_DURATION,
    build: (state) => {
      const objects = (state?.objects ?? []).filter(
        (o) => o && o.transform && isVec3(o.transform.position),
      );
      if (objects.length === 0) return [];

      const { stagger, moveDuration } = computeStagger(objects.length, DROP_BOUNCE_DURATION, 0.15);
      const tracks: KeyframeTrack[] = [];

      for (let i = 0; i < objects.length; i++) {
        const o = objects[i];
        const t0 = i * stagger;
        const [x, y, z] = o.transform.position;
        const name = o.name || o.id;
        tracks.push(
          makeTrack(animPath.objectPosition(o.id), `${name} · 位置`, [
            { time: t0, value: [x, y + 30, z], easing: 'bouncy' },
            { time: t0 + moveDuration, value: [x, y, z], easing: 'bouncy' },
          ]),
        );
      }
      return tracks;
    },
  },

  {
    id: 'tilt-parallax',
    nameZh: '视差微倾',
    blurb: '机位小幅左右平移来回一次，前景与背景拉出景深层次',
    duration: TILT_PARALLAX_DURATION,
    build: (state) => {
      const cam = readCamera(state);
      if (!cam) return [];

      const right = cameraRight(cam.position, cam.target);
      const dist = lengthVec3(subVec3(cam.position, cam.target));
      // 幅度随取景距离自适应，保证任何景别下都是「小幅」
      const amp = clamp(dist * 0.09, 3, 12);
      const offset = scaleVec3(right, amp);
      const left = addVec3(cam.position, offset);
      const rightPos = subVec3(cam.position, offset);

      return [
        makeTrack(animPath.cameraPosition, '相机 · 位置', [
          { time: 0, value: cam.position, easing: 'easeInOut' },
          { time: TILT_PARALLAX_DURATION * 0.25, value: left, easing: 'easeInOut' },
          { time: TILT_PARALLAX_DURATION * 0.75, value: rightPos, easing: 'easeInOut' },
          { time: TILT_PARALLAX_DURATION, value: cam.position, easing: 'easeInOut' },
        ]),
      ];
    },
  },

  {
    id: 'hero-sweep',
    nameZh: '主视觉扫光',
    blurb: '环境光旋转 180° 掠过金属与玻璃高光，配 10% 轻推',
    duration: HERO_SWEEP_DURATION,
    build: (state) => {
      const tracks: KeyframeTrack[] = [];

      const envRot = state?.environment?.rotation;
      if (typeof envRot === 'number' && Number.isFinite(envRot)) {
        tracks.push(
          makeTrack(animPath.envRotation, '环境光 · 旋转', [
            { time: 0, value: envRot, easing: 'expoInOut' },
            { time: HERO_SWEEP_DURATION, value: envRot + 180, easing: 'expoInOut' },
          ]),
        );
      }

      const cam = readCamera(state);
      if (cam) {
        tracks.push(
          makeTrack(animPath.cameraPosition, '相机 · 位置', [
            { time: 0, value: cam.position, easing: 'expoOut' },
            { time: HERO_SWEEP_DURATION, value: dollyAlongView(cam.position, cam.target, 0.9), easing: 'expoOut' },
          ]),
        );
      }
      return tracks;
    },
  },

  {
    id: 'unfold-arc',
    nameZh: '弧形展开',
    blurb: '多样机先向中心蓄力，再按序错峰沿弧线向两侧铺开',
    duration: UNFOLD_ARC_DURATION,
    build: (state) => {
      const objects = (state?.objects ?? []).filter(
        (o) => o && o.transform && isVec3(o.transform.position) && isVec3(o.transform.rotation),
      );
      if (objects.length === 0) return [];

      let sumX = 0;
      let sumZ = 0;
      for (let i = 0; i < objects.length; i++) {
        sumX += objects[i].transform.position[0];
        sumZ += objects[i].transform.position[2];
      }
      const centerX = sumX / objects.length;
      const centerZ = sumZ / objects.length;

      const { stagger, moveDuration } = computeStagger(objects.length, UNFOLD_ARC_DURATION, 0.28);
      const tracks: KeyframeTrack[] = [];

      for (let i = 0; i < objects.length; i++) {
        const o = objects[i];
        const end = o.transform.position;
        const [rx, ry, rz] = o.transform.rotation;
        const name = o.name || o.id;

        const dx = end[0] - centerX;
        const side = Math.abs(dx) > 0.5 ? (dx > 0 ? 1 : -1) : i % 2 === 0 ? -1 : 1;

        let start: Vec3;
        if (objects.length === 1) {
          // 单对象时中心收拢无意义，改为从侧后方划弧入场
          start = [end[0] - side * 14, end[1] - 4, end[2] - 6];
        } else {
          start = lerpVec3(end, [centerX, end[1], centerZ], 0.6);
          if (lengthVec3(subVec3(start, end)) < 1) {
            start = [end[0] - side * 16, end[1] - 4, end[2]];
          }
        }

        const apex = addVec3(lerpVec3(start, end, 0.55), [side * 2.5, 6, 3]);
        const t0 = i * stagger;

        tracks.push(
          makeTrack(animPath.objectPosition(o.id), `${name} · 位置`, [
            { time: t0, value: start, easing: 'anticipate' },
            { time: t0 + moveDuration * 0.58, value: apex, easing: 'easeOut' },
            { time: t0 + moveDuration, value: end, easing: 'linear' },
          ]),
          makeTrack(animPath.objectRotation(o.id), `${name} · 旋转`, [
            { time: t0, value: [rx, ry + side * 18, rz], easing: 'expoOut' },
            { time: t0 + moveDuration, value: [rx, ry, rz], easing: 'expoOut' },
          ]),
        );
      }
      return tracks;
    },
  },

  {
    id: 'focus-pull',
    nameZh: '焦点呼吸',
    blurb: '焦距 50→135→50mm 缓慢呼吸，配机位前后微移，无缝循环',
    duration: FOCUS_PULL_DURATION,
    build: (state) => {
      const cam = readCamera(state);
      if (!cam) return [];

      const half = FOCUS_PULL_DURATION / 2;
      return [
        makeTrack(animPath.cameraFocalLength, '相机 · 焦距', [
          { time: 0, value: 50, easing: 'easeInOut' },
          { time: half, value: 135, easing: 'easeInOut' },
          { time: FOCUS_PULL_DURATION, value: 50, easing: 'easeInOut' },
        ]),
        makeTrack(animPath.cameraPosition, '相机 · 位置', [
          { time: 0, value: cam.position, easing: 'easeInOut' },
          { time: half, value: dollyAlongView(cam.position, cam.target, 0.9), easing: 'easeInOut' },
          { time: FOCUS_PULL_DURATION, value: cam.position, easing: 'easeInOut' },
        ]),
      ];
    },
  },

  {
    id: 'text-rise',
    nameZh: '字幕入场',
    blurb: '全部文字图层上移 6% 并由隐到显，杂志封面式入场',
    duration: TEXT_RISE_DURATION,
    build: (state) => {
      const layers = (state?.textLayers ?? []).filter(
        (t) => t && Number.isFinite(t.y) && Number.isFinite(t.opacity),
      );
      if (layers.length === 0) return [];

      const { stagger, moveDuration } = computeStagger(layers.length, TEXT_RISE_DURATION, 0.12);
      const tracks: KeyframeTrack[] = [];

      for (let i = 0; i < layers.length; i++) {
        const layer = layers[i];
        const t0 = i * stagger;
        const t1 = t0 + moveDuration;
        const name = layer.name || layer.text || layer.id;
        // TextLayer.y 为归一化画布坐标（0 = 顶，1 = 底），「上移」即 y 减小
        const startY = Math.min(1.1, layer.y + 0.06);

        tracks.push(
          makeTrack(animPath.textY(layer.id), `${name} · 垂直位置`, [
            { time: t0, value: startY, easing: 'expoOut' },
            { time: t1, value: layer.y, easing: 'expoOut' },
          ]),
          makeTrack(animPath.textOpacity(layer.id), `${name} · 不透明度`, [
            { time: t0, value: 0, easing: 'expoOut' },
            { time: t1, value: layer.opacity, easing: 'expoOut' },
          ]),
        );
      }
      return tracks;
    },
  },
];

const MOTION_PRESET_MAP: ReadonlyMap<string, MotionPreset> = new Map(
  MOTION_PRESETS.map((p) => [p.id, p]),
);

/** 按 id 查预设 */
export function getMotionPreset(id: string): MotionPreset | undefined {
  return MOTION_PRESET_MAP.get(id);
}

/**
 * 便捷封装：按 id 生成轨道并带出建议时长，供 UI 一次性
 * `setTracks(res.tracks)` + `patchTimeline({ duration: res.duration })`。
 */
export function buildMotionPreset(
  id: string,
  state: SceneStoreState,
): { preset: MotionPreset; tracks: KeyframeTrack[]; duration: number } | null {
  const preset = getMotionPreset(id);
  if (!preset) return null;
  return { preset, tracks: preset.build(state), duration: preset.duration };
}
