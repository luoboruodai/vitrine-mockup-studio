/**
 * S11 `ui-panels` — 内置官方动态运镜预设（2 套）
 */

import type { ScenePreset } from '@/types/scene';
import { baseSnapshot, emptySlot } from './presetBase';

export const OFFICIAL_ANIMATED_PRESETS: ScenePreset[] = [
  {
    id: 'official-orbit-reveal',
    name: 'Orbit Reveal',
    nameZh: '环绕运镜揭幕',
    category: 'animated',
    official: true,
    thumbnail: 'linear-gradient(135deg,#0c0c0e 0%,#3a3a46 55%,#d8ff4a 100%)',
    tags: ['动态', '运镜', '环绕'],
    snapshot: baseSnapshot({
      objects: [
        {
          id: 'p5_phone',
          modelId: 'device-phone-pro',
          name: '旗舰手机',
          transform: { position: [0, 16, 0], rotation: [0, -35, 0], scale: [1, 1, 1] },
          params: {},
          media: { screen: emptySlot() },
          visible: true,
          locked: false,
        },
      ],
      camera: {
        focalLength: 50,
        position: [-28, 20, 56],
        target: [0, 14, 0],
        dofEnabled: true,
        focusDistance: 62,
        aperture: 2.4,
        bokehScale: 2.8,
        autoRotateSpeed: 0,
      },
      aspect: '9:16',
    }),
    timeline: {
      duration: 4,
      fps: 30,
      loop: true,
      simple: {
        enabled: true,
        easing: 'expoInOut',
        startCamera: { position: [-28, 20, 56], target: [0, 14, 0], focalLength: 50 },
        endCamera: { position: [28, 22, 56], target: [0, 14, 0], focalLength: 65 },
        startPoses: {
          p5_phone: { position: [0, 16, 0], rotation: [0, -35, 0], scale: [1, 1, 1] },
        },
        endPoses: {
          p5_phone: { position: [0, 18, 0], rotation: [0, 25, 0], scale: [1.06, 1.06, 1.06] },
        },
      },
    },
  },
  {
    id: 'official-gallery-wall',
    name: 'Gallery Wall',
    nameZh: '画廊海报墙推镜',
    category: 'animated',
    official: true,
    thumbnail: 'linear-gradient(135deg,#e8dcc8 0%,#ff6b5b 60%,#1c1c22 100%)',
    tags: ['动态', '画廊', '海报'],
    snapshot: baseSnapshot({
      objects: [
        {
          id: 'p6_wall',
          modelId: 'set-gallery-wall',
          name: '画廊展墙',
          transform: { position: [0, 0, -18], rotation: [0, 0, 0], scale: [1, 1, 1] },
          params: {},
          media: {},
          visible: true,
          locked: false,
        },
        {
          id: 'p6_poster',
          modelId: 'print-poster-wall',
          name: '墙面海报',
          transform: { position: [0, 26, -14], rotation: [0, 0, 0], scale: [1, 1, 1] },
          params: {},
          media: { poster: emptySlot() },
          visible: true,
          locked: false,
        },
      ],
      environment: {
        preset: 'golden-hour',
        intensity: 1.05,
        rotation: 70,
        showAsBackground: false,
        backgroundBlur: 0.35,
        customHdriUrl: null,
      },
      aspect: '16:9',
    }),
    timeline: {
      duration: 5,
      fps: 30,
      loop: true,
      simple: {
        enabled: true,
        easing: 'smoothStep',
        startCamera: { position: [-24, 26, 96], target: [0, 26, -14], focalLength: 35 },
        endCamera: { position: [4, 26, 62], target: [0, 26, -14], focalLength: 50 },
        startPoses: {},
        endPoses: {},
      },
    },
  },
];
