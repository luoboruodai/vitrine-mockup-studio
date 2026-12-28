import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateAt, sampleTrack } from '@/anim/sampler';

const IDENTITY = { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] };

function makeState(overrides = {}) {
  return {
    objects: [
      {
        id: 'o1',
        modelId: 'device-phone-pro',
        name: '手机',
        transform: structuredClone(IDENTITY),
        visible: true,
        locked: false,
        params: {},
        media: {},
      },
    ],
    textLayers: [
      { id: 't1', name: '标题', text: 'Hi', x: 0.5, y: 0.2, rotation: 0, opacity: 1 },
    ],
    camera: { focalLength: 50, position: [0, 10, 60], target: [0, 0, 0] },
    environment: { rotation: 0 },
    backdrop: { opacity: 1 },
    timeline: {
      duration: 4,
      fps: 30,
      playing: false,
      loop: true,
      autoKeyframe: false,
      tracks: [],
      simple: {
        enabled: false,
        easing: 'linear',
        startCamera: null,
        endCamera: null,
        startPoses: {},
        endPoses: {},
      },
    },
    ...overrides,
  };
}

test('无动画时 evaluateAt 返回空补丁（缺省表示沿用 store）', () => {
  const st = makeState();
  const pose = evaluateAt(st, 1.5);
  assert.deepEqual(pose.camera, {});
  assert.deepEqual(pose.objectTransforms, {});
  assert.deepEqual(pose.textPatches, {});
  assert.equal(pose.envRotation, undefined);
  assert.equal(pose.backdropOpacity, undefined);
});

test('evaluateAt 是纯函数：不修改输入状态且多次调用结果一致', () => {
  const st = makeState();
  st.timeline.tracks = [
    {
      id: 'tr1',
      path: 'camera.focalLength',
      label: '焦距',
      keyframes: [
        { id: 'k1', time: 0, value: 24, easing: 'linear' },
        { id: 'k2', time: 4, value: 100, easing: 'linear' },
      ],
    },
  ];
  const before = structuredClone(st);
  const a = evaluateAt(st, 2);
  const b = evaluateAt(st, 2);
  assert.deepEqual(st, before, 'evaluateAt 修改了输入 state');
  assert.deepEqual(a, b);
  assert.ok(Math.abs(a.camera.focalLength - 62) < 1e-6, `got ${a.camera.focalLength}`);
});

test('simple 两点动画的旋转走最短路径（350° → 10° 应经过 0°，而非 180°）', () => {
  const st = makeState();
  st.timeline.simple = {
    enabled: true,
    easing: 'linear',
    startCamera: { position: [0, 10, 60], target: [0, 0, 0], focalLength: 50 },
    endCamera: { position: [0, 10, 60], target: [0, 0, 0], focalLength: 50 },
    startPoses: { o1: { position: [0, 0, 0], rotation: [0, 350, 0], scale: [1, 1, 1] } },
    endPoses: { o1: { position: [0, 0, 0], rotation: [0, 10, 0], scale: [1, 1, 1] } },
  };
  const mid = evaluateAt(st, 2);
  const ry = mid.objectTransforms.o1.rotation[1];
  const normalized = ((ry % 360) + 360) % 360;
  assert.ok(
    normalized < 5 || normalized > 355,
    `中点应为 0° 附近，实际 ${ry}（归一化 ${normalized}）`,
  );
});

test('轨道关键帧按分量线性插值，越界时间夹紧到端点', () => {
  const track = {
    id: 'tr',
    path: 'obj:o1.transform.position',
    label: '位置',
    keyframes: [
      { id: 'k1', time: 1, value: [0, 0, 0], easing: 'linear' },
      { id: 'k2', time: 3, value: [10, 20, -30], easing: 'linear' },
    ],
  };
  assert.deepEqual(sampleTrack(track, 0), [0, 0, 0]);
  assert.deepEqual(sampleTrack(track, 5), [10, 20, -30]);
  assert.deepEqual(sampleTrack(track, 2), [5, 10, -15]);
});

test('文字与环境/背景轨道写入对应补丁', () => {
  const st = makeState();
  st.timeline.tracks = [
    {
      id: 'a',
      path: 'text:t1.opacity',
      label: '透明度',
      keyframes: [
        { id: '1', time: 0, value: 0, easing: 'linear' },
        { id: '2', time: 2, value: 1, easing: 'linear' },
      ],
    },
    {
      id: 'b',
      path: 'backdrop.opacity',
      label: '背景不透明度',
      keyframes: [
        { id: '1', time: 0, value: 1, easing: 'linear' },
        { id: '2', time: 2, value: 0, easing: 'linear' },
      ],
    },
  ];
  const pose = evaluateAt(st, 1);
  assert.ok(Math.abs(pose.textPatches.t1.opacity - 0.5) < 1e-6);
  assert.ok(Math.abs(pose.backdropOpacity - 0.5) < 1e-6);
});

test('非有限时间输入不产生 NaN', () => {
  const st = makeState();
  st.timeline.tracks = [
    {
      id: 'tr1',
      path: 'camera.focalLength',
      label: '焦距',
      keyframes: [
        { id: 'k1', time: 0, value: 24, easing: 'linear' },
        { id: 'k2', time: 4, value: 100, easing: 'linear' },
      ],
    },
  ];
  const pose = evaluateAt(st, NaN);
  assert.ok(Number.isFinite(pose.camera.focalLength));
});
