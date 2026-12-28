/**
 * `AnimatablePath` 解析、判定与中文标签（纯函数，供 sampler / tracks 共用，避免循环依赖）
 *
 * 支持的全部格式（见 `src/types/scene.ts`）：
 *   camera.position | camera.target | camera.focalLength
 *   obj:<id>.transform.position | .rotation | .scale
 *   text:<id>.x | .y | .opacity | .rotation
 *   env.rotation
 *   backdrop.opacity
 */

import type { AnimatablePath, Vec3 } from '@/types/scene';

export type CameraAnimField = 'position' | 'target' | 'focalLength';
export type ObjectAnimField = 'position' | 'rotation' | 'scale';
export type TextAnimField = 'x' | 'y' | 'opacity' | 'rotation';

export type ParsedAnimatablePath =
  | { kind: 'camera'; field: CameraAnimField }
  | { kind: 'object'; objectId: string; field: ObjectAnimField }
  | { kind: 'text'; textId: string; field: TextAnimField }
  | { kind: 'env'; field: 'rotation' }
  | { kind: 'backdrop'; field: 'opacity' };

const OBJ_PREFIX = 'obj:';
const TEXT_PREFIX = 'text:';

const OBJ_SUFFIXES: readonly { suffix: string; field: ObjectAnimField }[] = [
  { suffix: '.transform.position', field: 'position' },
  { suffix: '.transform.rotation', field: 'rotation' },
  { suffix: '.transform.scale', field: 'scale' },
];

const TEXT_FIELDS: readonly TextAnimField[] = ['x', 'y', 'opacity', 'rotation'];

/**
 * 解析属性路径。使用前缀/后缀切片而非正则，既快又能容忍 id 中含 `.` 的极端工程文件。
 * 无法识别时返回 `null`（调用方优雅跳过，不抛错）。
 */
export function parseAnimatablePath(path: AnimatablePath | string): ParsedAnimatablePath | null {
  if (typeof path !== 'string' || path.length === 0) return null;

  switch (path) {
    case 'camera.position':
      return { kind: 'camera', field: 'position' };
    case 'camera.target':
      return { kind: 'camera', field: 'target' };
    case 'camera.focalLength':
      return { kind: 'camera', field: 'focalLength' };
    case 'env.rotation':
      return { kind: 'env', field: 'rotation' };
    case 'backdrop.opacity':
      return { kind: 'backdrop', field: 'opacity' };
    default:
      break;
  }

  if (path.startsWith(OBJ_PREFIX)) {
    for (let i = 0; i < OBJ_SUFFIXES.length; i++) {
      const { suffix, field } = OBJ_SUFFIXES[i];
      if (path.endsWith(suffix)) {
        const objectId = path.slice(OBJ_PREFIX.length, path.length - suffix.length);
        if (objectId.length > 0) return { kind: 'object', objectId, field };
      }
    }
    return null;
  }

  if (path.startsWith(TEXT_PREFIX)) {
    const dot = path.lastIndexOf('.');
    if (dot <= TEXT_PREFIX.length) return null;
    const textId = path.slice(TEXT_PREFIX.length, dot);
    const field = path.slice(dot + 1);
    if (textId.length > 0 && (TEXT_FIELDS as readonly string[]).includes(field)) {
      return { kind: 'text', textId, field: field as TextAnimField };
    }
    return null;
  }

  return null;
}

/** 该路径的值类型：Vec3 还是标量 */
export function getPathValueType(path: AnimatablePath | string): 'vec3' | 'number' | null {
  const parsed = parseAnimatablePath(path);
  if (!parsed) return null;
  switch (parsed.kind) {
    case 'camera':
      return parsed.field === 'focalLength' ? 'number' : 'vec3';
    case 'object':
      return 'vec3';
    case 'text':
    case 'env':
    case 'backdrop':
      return 'number';
  }
}

/** 是否为角度类路径（单位：度），供最短路径插值判定 */
export function isAngularPath(path: AnimatablePath | string): boolean {
  const parsed = parseAnimatablePath(path);
  if (!parsed) return false;
  return (
    (parsed.kind === 'object' && parsed.field === 'rotation') ||
    (parsed.kind === 'text' && parsed.field === 'rotation') ||
    parsed.kind === 'env'
  );
}

/** 路径对应的展示单位（空串表示无量纲） */
export function getPathUnit(path: AnimatablePath | string): string {
  const parsed = parseAnimatablePath(path);
  if (!parsed) return '';
  switch (parsed.kind) {
    case 'camera':
      if (parsed.field === 'focalLength') return 'mm';
      return 'cm';
    case 'object':
      if (parsed.field === 'position') return 'cm';
      if (parsed.field === 'rotation') return '°';
      return '×';
    case 'text':
      if (parsed.field === 'rotation') return '°';
      return '';
    case 'env':
      return '°';
    case 'backdrop':
      return '';
  }
}

const CAMERA_FIELD_LABELS: Record<CameraAnimField, string> = {
  position: '位置',
  target: '目标点',
  focalLength: '焦距',
};

const OBJECT_FIELD_LABELS: Record<ObjectAnimField, string> = {
  position: '位置',
  rotation: '旋转',
  scale: '缩放',
};

const TEXT_FIELD_LABELS: Record<TextAnimField, string> = {
  x: '水平位置',
  y: '垂直位置',
  opacity: '不透明度',
  rotation: '旋转',
};

export const PATH_GROUP_LABELS = {
  camera: '相机',
  object: '对象',
  text: '文字',
  scene: '环境与背景',
} as const;

/** 供下拉分组使用的路径分组名 */
export function getPathGroup(path: AnimatablePath | string): string {
  const parsed = parseAnimatablePath(path);
  if (!parsed) return '其他';
  switch (parsed.kind) {
    case 'camera':
      return PATH_GROUP_LABELS.camera;
    case 'object':
      return PATH_GROUP_LABELS.object;
    case 'text':
      return PATH_GROUP_LABELS.text;
    case 'env':
    case 'backdrop':
      return PATH_GROUP_LABELS.scene;
  }
}

/** 仅需 id → 名称 的最小解析能力，避免 paths.ts 反向依赖 store */
export interface PathNameLookup {
  objectName?: (id: string) => string | undefined;
  textName?: (id: string) => string | undefined;
}

/**
 * 生成属性路径的中文标签（与 `listAnimatablePaths` 保持一致）。
 * 查不到对象/文字名时回退为 id，保证已删除对象的旧轨道仍有可读标签。
 */
export function formatPathLabel(path: AnimatablePath | string, lookup?: PathNameLookup): string {
  const parsed = parseAnimatablePath(path);
  if (!parsed) return String(path);
  switch (parsed.kind) {
    case 'camera':
      return `相机 · ${CAMERA_FIELD_LABELS[parsed.field]}`;
    case 'object': {
      const name = lookup?.objectName?.(parsed.objectId) ?? parsed.objectId;
      return `${name} · ${OBJECT_FIELD_LABELS[parsed.field]}`;
    }
    case 'text': {
      const name = lookup?.textName?.(parsed.textId) ?? parsed.textId;
      return `${name} · ${TEXT_FIELD_LABELS[parsed.field]}`;
    }
    case 'env':
      return '环境光 · 旋转';
    case 'backdrop':
      return '背景 · 不透明度';
  }
}

/** 构造各类 AnimatablePath 的小工具（避免调用方手写模板串出错） */
export const animPath = {
  cameraPosition: 'camera.position' as AnimatablePath,
  cameraTarget: 'camera.target' as AnimatablePath,
  cameraFocalLength: 'camera.focalLength' as AnimatablePath,
  envRotation: 'env.rotation' as AnimatablePath,
  backdropOpacity: 'backdrop.opacity' as AnimatablePath,
  objectPosition: (id: string): AnimatablePath => `obj:${id}.transform.position`,
  objectRotation: (id: string): AnimatablePath => `obj:${id}.transform.rotation`,
  objectScale: (id: string): AnimatablePath => `obj:${id}.transform.scale`,
  textX: (id: string): AnimatablePath => `text:${id}.x`,
  textY: (id: string): AnimatablePath => `text:${id}.y`,
  textOpacity: (id: string): AnimatablePath => `text:${id}.opacity`,
  textRotation: (id: string): AnimatablePath => `text:${id}.rotation`,
};

/** 供内部构造 Vec3 字面量时保持元组类型 */
export function vec3(x: number, y: number, z: number): Vec3 {
  return [x, y, z];
}
