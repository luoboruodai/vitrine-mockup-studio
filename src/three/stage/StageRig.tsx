/**
 * 环境与舞台（S07 独占）
 *
 * 职责：
 * 1. 环境光：程序化无缝影棚环境 `<HdriEnvironment>`；`showAsBackground` 时同时作背景
 * 2. 背景：统一走 `BackdropDome`（color / gradient / image，支持透明度与色标精确还原）；
 *    transparent 或 envAsBackground 时关闭背景球，由 scene.background 或清屏透明度接管
 * 3. 地面：shadow（纯接触阴影无缝地台）/ reflective（平面镜面 + 接触阴影）/ clay（柔边哑光圆台）/ none
 *
 * 根因修复要点：
 * - drei ContactShadows 渲染离屏深度图时把 scene.background 置 null 却沿用渲染器 clearAlpha；
 *   此前全局 clearAlpha=1 会把整张 170×170 阴影平面清成 alpha=1，变成一块半透明黑灰底板，
 *   形成贯穿全屏的假地平线！这里统一 `gl.setClearAlpha(0)`，非透明画面由背景球/背景色写满 alpha，
 *   ContactShadows 只保留真实物体投影，接缝彻底消失。
 * - MeshReflectorMaterial 反射相机只看 layer 0（看不到 layer 2 背景球）且把反射乘在深色 floorColor 上，
 *   导致反射死黑、地板与地面断层。这里给镜面通道提供匹配的 scene.background 底色（主画面被背景球覆盖），
 *   并通过 onBeforeCompile 把平面反射按菲涅尔与距离衰减混合进出射光，而不是乘进 diffuseColor；
 *   反射材质 FBO 相关 props 保持常量、滑杆参数走 uniforms 原地更新，拖动滑杆不再重建/泄漏 RenderTarget。
 * - 主光/补光/轮廓光按预设配色并随 environment.intensity 与 environment.rotation（含关键帧）联动。
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { MeshReflectorMaterial as ReflectorMaterialClass } from '@react-three/drei/materials/MeshReflectorMaterial';
import { BlurPass } from '@react-three/drei/materials/BlurPass';
import * as THREE from 'three';
import { useSceneStore } from '@/store/sceneStore';
import { HdriEnvironment } from './HdriEnvironment';
import { BackdropDome } from './BackdropDome';
import { HDRI_CYC, HDRI_DIRECT } from './hdriPresets';
import {
  getPoseOverride,
  getStageRestoreEpoch,
  isStageContextLost,
  registerPoseApplier,
  subscribeStageContext,
} from './canvasBridge';

export const STAGE_LAYER_UI = 1;
export const STAGE_LAYER_BACKDROP = 2;
/** 选中角标独占层：仅主相机渲染，绝不进入接触阴影与地面反射等离屏通道 */
export const STAGE_LAYER_CUE = 3;

const CLAY_RADIUS = 180;
const MIRROR_BLUR: [number, number] = [170, 170];

function clamp01(v: number, fallback = 0): number {
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback;
}

function finiteOr(v: number | undefined, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

/** 安全写入 ShaderMaterial uniform：槽位不存在时补齐 { value }，绝不直接对可能为 undefined 的 uniform 取 .value */
function setShaderUniformValue(
  material: THREE.ShaderMaterial,
  name: string,
  value: unknown,
): void {
  const uniforms = material.uniforms as Record<string, THREE.IUniform | undefined> | undefined;
  if (!uniforms) return;
  const slot = uniforms[name];
  if (slot) {
    slot.value = value;
  } else {
    uniforms[name] = { value };
  }
}

const BLUR_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
  }
`;

const H_BLUR_FRAGMENT = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform float h;
  varying vec2 vUv;
  void main() {
    vec4 sum = vec4( 0.0 );
    sum += texture2D( tDiffuse, vec2( vUv.x - 4.0 * h, vUv.y ) ) * 0.051;
    sum += texture2D( tDiffuse, vec2( vUv.x - 3.0 * h, vUv.y ) ) * 0.0918;
    sum += texture2D( tDiffuse, vec2( vUv.x - 2.0 * h, vUv.y ) ) * 0.12245;
    sum += texture2D( tDiffuse, vec2( vUv.x - 1.0 * h, vUv.y ) ) * 0.1531;
    sum += texture2D( tDiffuse, vec2( vUv.x, vUv.y ) ) * 0.1633;
    sum += texture2D( tDiffuse, vec2( vUv.x + 1.0 * h, vUv.y ) ) * 0.1531;
    sum += texture2D( tDiffuse, vec2( vUv.x + 2.0 * h, vUv.y ) ) * 0.12245;
    sum += texture2D( tDiffuse, vec2( vUv.x + 3.0 * h, vUv.y ) ) * 0.0918;
    sum += texture2D( tDiffuse, vec2( vUv.x + 4.0 * h, vUv.y ) ) * 0.051;
    gl_FragColor = sum;
  }
`;

const V_BLUR_FRAGMENT = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform float v;
  varying vec2 vUv;
  void main() {
    vec4 sum = vec4( 0.0 );
    sum += texture2D( tDiffuse, vec2( vUv.x, vUv.y - 4.0 * v ) ) * 0.051;
    sum += texture2D( tDiffuse, vec2( vUv.x, vUv.y - 3.0 * v ) ) * 0.0918;
    sum += texture2D( tDiffuse, vec2( vUv.x, vUv.y - 2.0 * v ) ) * 0.12245;
    sum += texture2D( tDiffuse, vec2( vUv.x, vUv.y - 1.0 * v ) ) * 0.1531;
    sum += texture2D( tDiffuse, vec2( vUv.x, vUv.y ) ) * 0.1633;
    sum += texture2D( tDiffuse, vec2( vUv.x, vUv.y + 1.0 * v ) ) * 0.1531;
    sum += texture2D( tDiffuse, vec2( vUv.x, vUv.y + 2.0 * v ) ) * 0.12245;
    sum += texture2D( tDiffuse, vec2( vUv.x, vUv.y + 3.0 * v ) ) * 0.0918;
    sum += texture2D( tDiffuse, vec2( vUv.x, vUv.y + 4.0 * v ) ) * 0.051;
    gl_FragColor = sum;
  }
`;

// 零分配数值哈希：把 float64 位模式折进 32 位 FNV 混合，供静止态逐帧比对投影源状态
const HASH_F64 = new Float64Array(1);
const HASH_U32 = new Uint32Array(HASH_F64.buffer);

function hashInt(h: number, v: number): number {
  return Math.imul(h ^ (v | 0), 16777619) >>> 0;
}

function hashFloat(h: number, v: number): number {
  HASH_F64[0] = Number.isFinite(v) ? v : 0;
  h = Math.imul(h ^ HASH_U32[0], 16777619) >>> 0;
  return Math.imul(h ^ HASH_U32[1], 16777619) >>> 0;
}

function hashLocalTransform(h: number, obj: THREE.Object3D): number {
  h = hashFloat(h, obj.position.x);
  h = hashFloat(h, obj.position.y);
  h = hashFloat(h, obj.position.z);
  h = hashFloat(h, obj.quaternion.x);
  h = hashFloat(h, obj.quaternion.y);
  h = hashFloat(h, obj.quaternion.z);
  h = hashFloat(h, obj.quaternion.w);
  h = hashFloat(h, obj.scale.x);
  h = hashFloat(h, obj.scale.y);
  h = hashFloat(h, obj.scale.z);
  return h;
}

/**
 * 与 shadowCamera（layer 0）实际参与离屏绘制的对象集合对齐的场景签名：
 * - 严格按 Three `projectObject` 语义跳过 `visible=false` 整棵子树；
 * - 对可见容器（Group/Object3D）混合局部 position/quaternion/scale，父组位移不会漏检；
 * - 只对 layer 0 的 mesh/line/points 混合局部变换、geometry.id 与 material.visible
 *   （Three 即使使用 overrideMaterial 也会按 material.visible 过滤 renderList）；
 * - 跳过相机、灯光与非 layer 0 的背景球/角标自身变换，避免仅旋转主相机时误判置脏。
 */
function hashShadowScene(obj: THREE.Object3D, layerMask: number, h: number): number {
  if (!obj.visible) return h;
  h = hashInt(h, obj.id);
  const mesh = obj as THREE.Mesh;
  const isRenderable = Boolean(mesh.isMesh || 'isLine' in obj || 'isPoints' in obj || 'isSprite' in obj);
  if (isRenderable) {
    if ((obj.layers.mask & layerMask) !== 0) {
      h = hashInt(h, 0x9e37);
      h = hashLocalTransform(h, obj);
      h = hashInt(h, mesh.geometry ? mesh.geometry.id : 0);
      const material = mesh.material;
      if (Array.isArray(material)) {
        h = hashInt(h, material.length);
        for (let i = 0; i < material.length; i++) {
          h = hashInt(h, material[i]?.visible ? 1 : 0);
        }
      } else {
        h = hashInt(h, material?.visible ? 1 : 0);
      }
    }
  } else if (!('isCamera' in obj) && !('isLight' in obj)) {
    h = hashLocalTransform(h, obj);
  }
  const children = obj.children;
  for (let i = 0; i < children.length; i++) {
    h = hashShadowScene(children[i], layerMask, h);
  }
  return h;
}

/**
 * 自管理 ContactShadows（与 drei ContactShadows 着色与投影参数一致，补齐其缺失的清屏、深度遮挡与资源释放）：
 * - drei ContactShadows 在 useMemo 创建 2 张 RenderTarget 与 3 个材质却从不 dispose：切换地面材质或画质档
 *   每次都会泄漏数十 MB 显存，长会话显存膨胀引发 GPU 进程重置（整窗频闪黑）与 WebGL 上下文丢失；
 * - 置脏重烘：监听对象列表/变换/参数/材质与对象可见性/阴影参数/画布尺寸/WebGL 恢复代次并逐帧比对场景签名；
 *   静止时直接复用已烘好的 RenderTarget（零深度场景渲染、零模糊 Pass）；动画播放、时间轴走帧、拖拽变换
 *   （store transform 连续写入）与导出/姿态覆盖期间强制每帧重烘，确保动态阴影逐帧正确；
 * - shadowCamera 明确只渲染 layer 0（模型所在层），不盲 traverse 覆盖相机图层（避免拍进 layer 1 阴影面片、
 *   layer 2 背景球与 layer 3 选中角标）；阴影面片自身放在 layer 1，仅主相机可见；
 * - EffectComposer 会把 gl.autoClear 置为 false：离屏深度与模糊 RT 若依赖自动清屏会永久累积历史样机残影，
 *   并被模糊 Pass 反复扩散成椭圆盘与白环；因此**每次重烘（含切换样机后的首次重烘）仍显式放开颜色/深度写掩码，
 *   以 (0,0,0,0) 清颜色、以 1 清深度再渲染**，并在 finally 中完整恢复
 *   clearColor/clearAlpha/autoClear/shadowMap/renderTarget/background/overrideMaterial；
 * - depthMaterial 开启 depthTest/depthWrite + DoubleSide：仰拍正交相机到地面最近（最低）的表面稳定胜出，
 *   不受网格绘制顺序影响，避免高层几何或开口内壁覆盖底部接触阴影形成环带与孔洞。
 */
function ManagedContactShadows({
  position,
  opacity,
  blur,
  scale,
  far,
  near,
  resolution,
  color,
  layer,
}: {
  position: [number, number, number];
  opacity: number;
  blur: number;
  scale: number;
  far: number;
  near: number;
  resolution: number;
  color: string;
  layer: number;
}) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const sizeWidth = useThree((s) => s.size.width);
  const sizeHeight = useThree((s) => s.size.height);
  const dpr = useThree((s) => s.viewport.dpr);
  const groupRef = useRef<THREE.Group>(null);
  const meshRef = useRef<THREE.Mesh>(null);
  const shadowCameraRef = useRef<THREE.OrthographicCamera>(null);
  const dirtyRef = useRef(true);
  const hasBakedRef = useRef(false);
  const lastSignatureRef = useRef(0);
  const lastPlayheadRef = useRef<number | null>(null);
  const lastRestoreEpochRef = useRef(getStageRestoreEpoch());
  const prevClearColor = useMemo(() => new THREE.Color(), []);

  const width = Number.isFinite(scale) ? scale : 170;
  const height = width;
  const safeResolution = Number.isFinite(resolution) ? Math.max(64, Math.round(resolution)) : 512;
  const safeBlur = Number.isFinite(blur) ? Math.max(0.1, blur) : 2.6;
  const px = position[0];
  const py = position[1];
  const pz = position[2];

  const resources = useMemo(() => {
    const renderTarget = new THREE.WebGLRenderTarget(safeResolution, safeResolution, {
      depthBuffer: true,
      stencilBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    const renderTargetBlur = new THREE.WebGLRenderTarget(safeResolution, safeResolution, {
      depthBuffer: false,
      stencilBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    renderTargetBlur.texture.generateMipmaps = false;
    renderTarget.texture.generateMipmaps = false;

    const planeGeometry = new THREE.PlaneGeometry(width, height).rotateX(Math.PI / 2);
    const blurPlane = new THREE.Mesh(planeGeometry);
    blurPlane.layers.set(0);
    blurPlane.frustumCulled = false;

    const depthMaterial = new THREE.MeshDepthMaterial();
    depthMaterial.depthTest = true;
    depthMaterial.depthWrite = true;
    depthMaterial.side = THREE.DoubleSide;
    depthMaterial.blending = THREE.NoBlending;
    depthMaterial.onBeforeCompile = (shader) => {
      shader.uniforms = {
        ...shader.uniforms,
        ucolor: { value: new THREE.Color(color) },
      };
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', 'uniform vec3 ucolor;\nvoid main() {')
        .replace(
          'vec4( vec3( 1.0 - fragCoordZ ), opacity );',
          'vec4( ucolor * fragCoordZ * 2.0, ( 1.0 - fragCoordZ ) * 1.0 );',
        );
    };

    const horizontalBlurMaterial = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, h: { value: 1 / 512 } },
      vertexShader: BLUR_VERTEX,
      fragmentShader: H_BLUR_FRAGMENT,
    });
    const verticalBlurMaterial = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, v: { value: 1 / 512 } },
      vertexShader: BLUR_VERTEX,
      fragmentShader: V_BLUR_FRAGMENT,
    });
    verticalBlurMaterial.depthTest = horizontalBlurMaterial.depthTest = false;
    verticalBlurMaterial.depthWrite = horizontalBlurMaterial.depthWrite = false;

    const planeMaterial = new THREE.MeshBasicMaterial({
      transparent: true,
      map: renderTarget.texture,
      opacity: 1,
      depthWrite: false,
    });

    return {
      renderTarget,
      renderTargetBlur,
      planeGeometry,
      blurPlane,
      depthMaterial,
      horizontalBlurMaterial,
      verticalBlurMaterial,
      planeMaterial,
    };
  }, [safeResolution, width, height, color]);

  useEffect(() => {
    return () => {
      resources.renderTarget.dispose();
      resources.renderTargetBlur.dispose();
      resources.planeGeometry.dispose();
      resources.depthMaterial.dispose();
      resources.horizontalBlurMaterial.dispose();
      resources.verticalBlurMaterial.dispose();
      resources.planeMaterial.dispose();
    };
  }, [resources]);

  useLayoutEffect(() => {
    groupRef.current?.layers.set(layer);
    meshRef.current?.layers.set(layer);
    // 阴影相机只看 layer 0（模型），绝看不到 layer 1 阴影面片自身、layer 2 背景球与 layer 3 选中角标
    shadowCameraRef.current?.layers.set(0);
  }, [layer, resources]);

  useLayoutEffect(() => {
    resources.planeMaterial.opacity = clamp01(opacity, 0.55);
  }, [resources, opacity]);

  // 新 RT/材质（分辨率、尺寸、颜色变化）必须重烘，绝不直接复用未初始化的新 RenderTarget
  useLayoutEffect(() => {
    hasBakedRef.current = false;
    dirtyRef.current = true;
  }, [resources]);

  // 阴影参数、画布尺寸/DPR 变化置脏（opacity 只作用面片材质、不进 RT，原地生效无需重烘；恢复代次由下方同步监听置脏）
  useLayoutEffect(() => {
    dirtyRef.current = true;
  }, [safeBlur, near, far, px, py, pz, layer, sizeWidth, sizeHeight, dpr]);

  // 对象列表/变换/参数/可见性、时间轴 scrub/走帧、导出开关与 WebGL 上下文事件置脏（同步订阅，无需 React 重渲）
  useEffect(() => {
    const unsubStore = useSceneStore.subscribe((state, prev) => {
      if (
        state.objects !== prev.objects ||
        state.stage !== prev.stage ||
        state.quality !== prev.quality ||
        state.playhead !== prev.playhead ||
        state.timeline !== prev.timeline ||
        state.exporting !== prev.exporting ||
        state.assets !== prev.assets
      ) {
        dirtyRef.current = true;
      }
    });
    const unsubContext = subscribeStageContext(() => {
      dirtyRef.current = true;
    });
    return () => {
      unsubStore();
      unsubContext();
    };
  }, []);

  // 姿态总线直写 Three 变换（不经过 store 引用变化）时置脏
  useEffect(() => {
    return registerPoseApplier(() => {
      dirtyRef.current = true;
    });
  }, []);

  useFrame(() => {
    const shadowCamera = shadowCameraRef.current;
    const group = groupRef.current;
    if (!shadowCamera || !group) return;
    if (isStageContextLost(gl)) return;

    const st = useSceneStore.getState();
    const playheadNow = Number.isFinite(st.playhead) ? st.playhead : 0;
    const restoreEpochNow = getStageRestoreEpoch();
    if (restoreEpochNow !== lastRestoreEpochRef.current) {
      lastRestoreEpochRef.current = restoreEpochNow;
      dirtyRef.current = true;
    }

    // 动画播放、时间轴走帧、逐帧覆盖与导出期间强制每帧重烘
    const forceEveryFrame =
      st.exporting ||
      st.timeline.playing ||
      getPoseOverride() !== null ||
      playheadNow !== lastPlayheadRef.current;

    let signature = 0;
    if (!forceEveryFrame) {
      signature = hashShadowScene(scene, shadowCamera.layers.mask, 2166136261 >>> 0);
      signature = hashFloat(signature, safeBlur);
      signature = hashFloat(signature, shadowCamera.near);
      signature = hashFloat(signature, shadowCamera.far);
      signature = hashFloat(signature, shadowCamera.left);
      signature = hashFloat(signature, shadowCamera.right);
      if (hasBakedRef.current && !dirtyRef.current && signature === lastSignatureRef.current) {
        // 完全静止：直接复用已烘好的 RenderTarget，本帧零离屏深度渲染、零模糊 Pass
        return;
      }
    }

    const prevRenderTarget = gl.getRenderTarget();
    const prevBackground = scene.background;
    const prevOverrideMaterial = scene.overrideMaterial;
    const prevGroupVisible = group.visible;
    const prevAutoClear = gl.autoClear;
    const prevShadowAutoUpdate = gl.shadowMap.autoUpdate;
    const prevClearAlpha = gl.getClearAlpha();
    gl.getClearColor(prevClearColor);
    const glContext = gl.getContext();
    const prevColorMask = glContext.getParameter(glContext.COLOR_WRITEMASK) as [boolean, boolean, boolean, boolean];
    const prevDepthMask = glContext.getParameter(glContext.DEPTH_WRITEMASK) as boolean;

    // 不依赖 gl.autoClear（EffectComposer 会将其置 false），逐目标显式清屏；放开 color/depth 写掩码确保可清
    const clearOffscreenTarget = (target: THREE.WebGLRenderTarget, clearDepth: boolean) => {
      gl.setRenderTarget(target);
      gl.state.buffers.color.setMask(true);
      if (clearDepth) gl.state.buffers.depth.setMask(true);
      gl.clear(true, clearDepth, false);
    };

    const blurShadows = (b: number) => {
      resources.blurPlane.visible = true;
      resources.blurPlane.material = resources.horizontalBlurMaterial;
      setShaderUniformValue(
        resources.horizontalBlurMaterial,
        'tDiffuse',
        resources.renderTarget.texture,
      );
      setShaderUniformValue(resources.horizontalBlurMaterial, 'h', b * (1 / 256));
      clearOffscreenTarget(resources.renderTargetBlur, false);
      gl.render(resources.blurPlane, shadowCamera);
      resources.blurPlane.material = resources.verticalBlurMaterial;
      setShaderUniformValue(
        resources.verticalBlurMaterial,
        'tDiffuse',
        resources.renderTargetBlur.texture,
      );
      setShaderUniformValue(resources.verticalBlurMaterial, 'v', b * (1 / 256));
      clearOffscreenTarget(resources.renderTarget, false);
      gl.render(resources.blurPlane, shadowCamera);
      resources.blurPlane.visible = false;
    };

    try {
      group.visible = false;
      scene.background = null;
      scene.overrideMaterial = resources.depthMaterial;
      gl.autoClear = false;
      gl.shadowMap.autoUpdate = false;
      gl.setClearColor(0x000000, 0);

      // 每次重烘仍完整清颜色与深度再渲：彻底清掉上一帧/上一款样机残留，模糊也只在本次干净图上进行
      clearOffscreenTarget(resources.renderTarget, true);
      gl.render(scene, shadowCamera);
      blurShadows(safeBlur);
      blurShadows(safeBlur * 0.4);

      hasBakedRef.current = true;
      dirtyRef.current = false;
      lastPlayheadRef.current = playheadNow;
      if (!forceEveryFrame) lastSignatureRef.current = signature;
    } finally {
      resources.blurPlane.visible = false;
      group.visible = prevGroupVisible;
      scene.overrideMaterial = prevOverrideMaterial;
      scene.background = prevBackground;
      gl.setClearColor(prevClearColor, prevClearAlpha);
      gl.autoClear = prevAutoClear;
      gl.shadowMap.autoUpdate = prevShadowAutoUpdate;
      // setMask 同步 three 状态缓存，原生写掩码兜底精确还原四通道与锁定场景
      gl.state.buffers.color.setMask(prevColorMask[0]);
      gl.state.buffers.depth.setMask(prevDepthMask);
      glContext.colorMask(prevColorMask[0], prevColorMask[1], prevColorMask[2], prevColorMask[3]);
      glContext.depthMask(prevDepthMask);
      gl.setRenderTarget(prevRenderTarget);
    }
  });

  return (
    <group ref={groupRef} position={position} rotation-x={Math.PI / 2}>
      <mesh ref={meshRef} geometry={resources.planeGeometry} scale={[1, -1, 1]} rotation={[-Math.PI / 2, 0, 0]}>
        <primitive object={resources.planeMaterial} attach="material" />
      </mesh>
      <orthographicCamera ref={shadowCameraRef} args={[-width / 2, width / 2, height / 2, -height / 2, near, far]} />
    </group>
  );
}

/** 接触阴影包装：统一放在 layer 1（主相机可见），避免进入镜面反射相机与其它阴影相机造成重影 */
function ContactShadowPlane({
  floorY,
  opacity,
  blur,
  resolution,
}: {
  floorY: number;
  opacity: number;
  blur: number;
  resolution: number;
}) {
  return (
    <ManagedContactShadows
      position={[0, floorY + 0.02, 0]}
      opacity={opacity}
      blur={blur}
      scale={170}
      far={34}
      near={0}
      resolution={resolution}
      color="#000000"
      layer={STAGE_LAYER_UI}
    />
  );
}

/** 给 MeshReflectorMaterial 注入影棚式反射混合（只执行一次，uniforms 由 drei 自身绑定，绝不直接取 .value） */
function patchReflectorShader(mat: THREE.MeshStandardMaterial) {
  if (mat.userData.__studioReflectorPatched) return;
  mat.userData.__studioReflectorPatched = true;
  const baseCompile = mat.onBeforeCompile;

  mat.onBeforeCompile = function (shader, renderer) {
    if (!shader.defines) shader.defines = {};
    if (!shader.uniforms) shader.uniforms = {};
    // 字段已由无参构造初始化完毕，drei 的 baseCompile 会把 _mirror/_blurStrength 等绑定进 shader.uniforms
    baseCompile.call(this, shader, renderer);

    // 上游若调整锚点，保留 drei 原始反射输出兜底，避免 GLSL 引用未声明符号导致编译失败黑屏
    const mixAnchor =
      'diffuseColor.rgb = diffuseColor.rgb * ((1.0 - min(1.0, mirror)) + newMerge.rgb * mixStrength);';
    const vertexAnchor = '#include <worldpos_vertex>';
    if (
      !shader.fragmentShader.includes(mixAnchor) ||
      !shader.fragmentShader.includes('#include <opaque_fragment>') ||
      !shader.vertexShader.includes(vertexAnchor)
    ) {
      return;
    }

    shader.vertexShader = `varying vec3 vStageWorldPos;\n${shader.vertexShader}`.replace(
      vertexAnchor,
      `${vertexAnchor}
       vStageWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
    );

    shader.fragmentShader = `varying vec3 vStageWorldPos;\n${shader.fragmentShader}`
      .replace(mixAnchor, 'vec3 studioPlanarRefl = newMerge.rgb;')
      .replace(
        '#include <opaque_fragment>',
        `{
          vec3 sReflDir = normalize(vViewPosition);
          float sNdv = clamp(dot(normal, sReflDir), 0.0, 1.0);
          float sFres = 0.14 + 0.86 * pow(1.0 - sNdv, 4.0);
          float sFade = 1.0 - smoothstep(80.0, 260.0, length(vStageWorldPos.xz));
          float sWeight = clamp(mirror * mixStrength * sFres * sFade, 0.0, 0.85);
          vec3 sTint = mix(vec3(1.0), diffuseColor.rgb * 2.2 + vec3(0.05), 0.22);
          outgoingLight = mix(outgoingLight, studioPlanarRefl * sTint, sWeight);
        }
        #include <opaque_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => 'vitrine-studio-reflector-v1';
  mat.needsUpdate = true;
}

/**
 * 自管理镜面反射材质（复用 drei ReflectorMaterialClass 与 BlurPass，替换缺少资源释放的 drei JSX 组件）：
 * - drei `<MeshReflectorMaterial>` 每次挂载创建 fbo1(HalfFloat+DepthTexture)、fbo2(HalfFloat)、BlurPass 两张
 *   HalfFloat FBO（1024² 下合计约 50MB 显存）却从不 dispose：切换 floor=preset/reflective/clay 反复挂载即
 *   线性泄漏显存 → 长会话 GPU OOM / 上下文丢失 / 全窗口合成器黑闪；
 * - FBO 与材质在卸载或 FBO 尺寸参数变化时完整 dispose（含 depthTexture、BlurPass 两张 RT、卷积材质与几何体）；
 * - useFrame 用 try/finally 恢复 parent.visible、gl.xr.enabled、shadowMap.autoUpdate 与 renderTarget，绝不残留隐藏物体；
 * - 反射相机 layers 保持默认 layer 0（看不到背景球层 2 与选中角标层 3），与既有视觉契约一致。
 */
function ManagedReflectorMaterial({
  meshRef,
  resolution = 1024,
  blur = MIRROR_BLUR,
  mixBlur = 1,
  mixStrength = 1,
  mirror = 0.5,
  roughness = 0.3,
  metalness = 0,
  color,
  depthScale = 0,
  minDepthThreshold = 1,
  maxDepthThreshold = 1,
}: {
  meshRef: RefObject<THREE.Mesh | null>;
  resolution?: number;
  blur?: [number, number];
  mixBlur?: number;
  mixStrength?: number;
  mirror?: number;
  roughness?: number;
  metalness?: number;
  color: string;
  depthScale?: number;
  minDepthThreshold?: number;
  maxDepthThreshold?: number;
}) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);

  const blurX = finiteOr(blur?.[0], 170);
  const blurY = finiteOr(blur?.[1], 170);
  const hasBlur = blurX + blurY > 0;
  const safeResolution = Math.max(64, Math.round(finiteOr(resolution, 1024)));
  const safeMixBlur = Math.max(0, finiteOr(mixBlur, 0.6));
  const safeMixStrength = Math.max(0, finiteOr(mixStrength, 1));
  const safeMirror = clamp01(mirror, 0.5);
  const safeRoughness = clamp01(roughness, 0.3);
  const safeMetalness = clamp01(metalness, 0);
  const safeDepthScale = Math.max(0, finiteOr(depthScale, 0));
  const safeMinDepthThreshold = finiteOr(minDepthThreshold, 1);
  const safeMaxDepthThreshold = finiteOr(maxDepthThreshold, 1);

  const resources = useMemo(() => {
    const parameters = {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      type: THREE.HalfFloatType,
    };
    const fbo1 = new THREE.WebGLRenderTarget(safeResolution, safeResolution, parameters);
    fbo1.depthBuffer = true;
    fbo1.depthTexture = new THREE.DepthTexture(safeResolution, safeResolution);
    fbo1.depthTexture.format = THREE.DepthFormat;
    fbo1.depthTexture.type = THREE.UnsignedShortType;

    const fbo2 = new THREE.WebGLRenderTarget(safeResolution, safeResolution, parameters);
    const blurpass = new BlurPass({
      gl,
      resolution: safeResolution,
      width: blurX,
      height: blurY,
      minDepthThreshold: safeMinDepthThreshold,
      maxDepthThreshold: safeMaxDepthThreshold,
      depthScale: safeDepthScale,
      depthToBlurRatioBias: 0.25,
    });

    const textureMatrix = new THREE.Matrix4();
    // 根因修复：drei MeshReflectorMaterial 构造器先 super(parameters) 后初始化 _mirror/_blurStrength 等字段，
    // 构造参数一旦含 mirror/mixStrength/tDiffuse 等键，setValues 读取 this[key] 即触发 getter 访问未初始化字段的 .value。
    // 必须无参构造，待字段初始化完成后走 setter 绑定，等价于 drei JSX 先 new 再赋 props 的顺序。
    const material = new ReflectorMaterialClass();
    material.roughness = safeRoughness;
    material.metalness = safeMetalness;
    material.color.set(color);
    material.mirror = safeMirror;
    material.mixBlur = safeMixBlur;
    material.mixStrength = safeMixStrength;
    material.hasBlur = hasBlur;
    material.textureMatrix = textureMatrix;
    material.tDiffuse = fbo1.texture;
    material.tDepth = fbo1.depthTexture;
    material.tDiffuseBlur = fbo2.texture;
    material.minDepthThreshold = safeMinDepthThreshold;
    material.maxDepthThreshold = safeMaxDepthThreshold;
    material.depthScale = safeDepthScale;
    material.depthToBlurRatioBias = 0.25;
    material.distortion = 1;
    material.mixContrast = 1;
    material.defines = {
      ...(hasBlur ? { USE_BLUR: '' } : {}),
      ...(safeDepthScale > 0 ? { USE_DEPTH: '' } : {}),
    };
    patchReflectorShader(material);

    return {
      fbo1,
      fbo2,
      blurpass,
      material,
      textureMatrix,
      virtualCamera: new THREE.PerspectiveCamera(),
      reflectorPlane: new THREE.Plane(),
      normal: new THREE.Vector3(),
      reflectorWorldPosition: new THREE.Vector3(),
      cameraWorldPosition: new THREE.Vector3(),
      rotationMatrix: new THREE.Matrix4(),
      lookAtPosition: new THREE.Vector3(0, 0, -1),
      clipPlane: new THREE.Vector4(),
      view: new THREE.Vector3(),
      target: new THREE.Vector3(),
      q: new THREE.Vector4(),
    };
    // 滑杆参数（mirror / mixBlur / mixStrength / roughness / color）走下方原地 setter 更新，不重建 FBO
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    gl,
    safeResolution,
    blurX,
    blurY,
    safeMinDepthThreshold,
    safeMaxDepthThreshold,
    safeDepthScale,
  ]);

  useEffect(() => {
    return () => {
      const { material, fbo1, fbo2, blurpass } = resources;
      material.dispose();
      fbo1.depthTexture?.dispose();
      fbo1.dispose();
      fbo2.dispose();
      blurpass.renderTargetA.dispose();
      blurpass.renderTargetB.dispose();
      blurpass.convolutionMaterial.dispose();
      blurpass.screen.geometry.dispose();
    };
  }, [resources]);

  useLayoutEffect(() => {
    const { material } = resources;
    material.mirror = safeMirror;
    material.mixStrength = safeMixStrength;
    material.mixBlur = safeMixBlur;
    material.roughness = safeRoughness;
    material.metalness = safeMetalness;
    material.minDepthThreshold = safeMinDepthThreshold;
    material.maxDepthThreshold = safeMaxDepthThreshold;
    material.depthScale = safeDepthScale;
    material.color.set(color);
  }, [
    resources,
    safeMirror,
    safeMixStrength,
    safeMixBlur,
    safeRoughness,
    safeMetalness,
    safeMinDepthThreshold,
    safeMaxDepthThreshold,
    safeDepthScale,
    color,
  ]);

  useFrame(() => {
    const parent = meshRef.current;
    if (!parent || isStageContextLost(gl)) return;

    const {
      fbo1,
      fbo2,
      blurpass,
      textureMatrix,
      virtualCamera,
      reflectorPlane,
      normal,
      reflectorWorldPosition,
      cameraWorldPosition,
      rotationMatrix,
      lookAtPosition,
      clipPlane,
      view,
      target,
      q,
    } = resources;

    // 与 drei MeshReflectorMaterial.beforeRender 完全一致的投影与斜裁剪平面计算
    reflectorWorldPosition.setFromMatrixPosition(parent.matrixWorld);
    cameraWorldPosition.setFromMatrixPosition(camera.matrixWorld);
    rotationMatrix.extractRotation(parent.matrixWorld);
    normal.set(0, 0, 1);
    normal.applyMatrix4(rotationMatrix);
    view.subVectors(reflectorWorldPosition, cameraWorldPosition);
    if (view.dot(normal) <= 0) {
      view.reflect(normal).negate();
      view.add(reflectorWorldPosition);
      rotationMatrix.extractRotation(camera.matrixWorld);
      lookAtPosition.set(0, 0, -1);
      lookAtPosition.applyMatrix4(rotationMatrix);
      lookAtPosition.add(cameraWorldPosition);
      target.subVectors(reflectorWorldPosition, lookAtPosition);
      target.reflect(normal).negate();
      target.add(reflectorWorldPosition);
      virtualCamera.position.copy(view);
      virtualCamera.up.set(0, 1, 0);
      virtualCamera.up.applyMatrix4(rotationMatrix);
      virtualCamera.up.reflect(normal);
      virtualCamera.lookAt(target);
      virtualCamera.far = camera.far;
      virtualCamera.updateMatrixWorld();
      virtualCamera.projectionMatrix.copy(camera.projectionMatrix);
      textureMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
      textureMatrix.multiply(virtualCamera.projectionMatrix);
      textureMatrix.multiply(virtualCamera.matrixWorldInverse);
      textureMatrix.multiply(parent.matrixWorld);
      reflectorPlane.setFromNormalAndCoplanarPoint(normal, reflectorWorldPosition);
      reflectorPlane.applyMatrix4(virtualCamera.matrixWorldInverse);
      clipPlane.set(reflectorPlane.normal.x, reflectorPlane.normal.y, reflectorPlane.normal.z, reflectorPlane.constant);
      const projectionMatrix = virtualCamera.projectionMatrix;
      q.x = (Math.sign(clipPlane.x) + projectionMatrix.elements[8]) / projectionMatrix.elements[0];
      q.y = (Math.sign(clipPlane.y) + projectionMatrix.elements[9]) / projectionMatrix.elements[5];
      q.z = -1.0;
      q.w = (1.0 + projectionMatrix.elements[10]) / projectionMatrix.elements[14];
      clipPlane.multiplyScalar(2.0 / clipPlane.dot(q));
      projectionMatrix.elements[2] = clipPlane.x;
      projectionMatrix.elements[6] = clipPlane.y;
      projectionMatrix.elements[10] = clipPlane.z + 1.0;
      projectionMatrix.elements[14] = clipPlane.w;
    }

    const currentXrEnabled = gl.xr.enabled;
    const currentShadowAutoUpdate = gl.shadowMap.autoUpdate;
    const prevRenderTarget = gl.getRenderTarget();
    try {
      parent.visible = false;
      gl.xr.enabled = false;
      gl.shadowMap.autoUpdate = false;
      gl.setRenderTarget(fbo1);
      gl.state.buffers.depth.setMask(true);
      if (!gl.autoClear) gl.clear();
      gl.render(scene, virtualCamera);
      if (hasBlur) blurpass.render(gl, fbo1, fbo2);
    } finally {
      gl.xr.enabled = currentXrEnabled;
      gl.shadowMap.autoUpdate = currentShadowAutoUpdate;
      parent.visible = true;
      gl.setRenderTarget(prevRenderTarget);
    }
  });

  return <primitive object={resources.material} attach="material" />;
}

export function StageRig() {
  const environment = useSceneStore((s) => s.environment);
  const backdrop = useSceneStore((s) => s.backdrop);
  const stage = useSceneStore((s) => s.stage);
  const assets = useSceneStore((s) => s.assets);
  const quality = useSceneStore((s) => s.quality);
  const exporting = useSceneStore((s) => s.exporting);
  const exportSettings = useSceneStore((s) => s.exportSettings);

  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);

  // 只有真正支持 alpha 的导出格式（PNG/WebP 静帧、WebM 视频）才隐藏影棚背景与地面；
  // JPEG 与 MP4/GIF 不支持透明，按界面提示忽略该选项，避免导出成片丢失影棚背景。
  const exportSupportsAlpha =
    exportSettings.kind === 'image'
      ? exportSettings.imageFormat !== 'jpeg'
      : exportSettings.videoFormat === 'webm';
  const transparent =
    backdrop.mode === 'transparent' ||
    (exporting && exportSettings.transparent && exportSupportsAlpha);
  const envAsBackground = environment.showAsBackground && !transparent;
  const floorY = Number.isFinite(stage.floorY) ? stage.floorY : 0;

  // ── 背景图片加载 ──
  const imageAsset = useMemo(() => {
    if (backdrop.mode !== 'image' || !backdrop.imageAssetId) return null;
    return assets.find((a) => a.id === backdrop.imageAssetId && a.kind === 'image') ?? null;
  }, [backdrop.mode, backdrop.imageAssetId, assets]);

  const [bgTexture, setBgTexture] = useState<THREE.Texture | null>(null);
  const bgTexRef = useRef<THREE.Texture | null>(null);
  useEffect(() => {
    let cancelled = false;
    // 切换图片前先释放本 effect 拥有的上一张贴图并清空引用，不在 setState updater 内做副作用，
    // 也避免新图加载期间继续拿已 dispose 的旧贴图当背景
    bgTexRef.current?.dispose();
    bgTexRef.current = null;
    setBgTexture(null);
    if (!imageAsset) return;

    const loader = new THREE.TextureLoader();
    loader.load(
      imageAsset.url,
      (tex) => {
        if (cancelled) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.generateMipmaps = false;
        bgTexRef.current = tex;
        setBgTexture(tex);
      },
      undefined,
      () => {
        if (!cancelled) setBgTexture(null);
      },
    );
    return () => {
      cancelled = true;
      bgTexRef.current?.dispose();
      bgTexRef.current = null;
    };
  }, [imageAsset]);

  // ── 背景模式裁决：非透明、非环境作背景时统一走背景球，避免 scene.background 与背景球叠层冲突 ──
  const domeMode: 0 | 1 | 2 | 3 | null = useMemo(() => {
    if (transparent || envAsBackground) return null;
    if (backdrop.mode === 'color') return 0;
    if (backdrop.mode === 'gradient') return backdrop.gradientType === 'radial' ? 2 : 1;
    if (backdrop.mode === 'image') return bgTexture ? 3 : 0;
    return null;
  }, [transparent, envAsBackground, backdrop.mode, backdrop.gradientType, bgTexture]);

  // 镜面地面反射相机只看 layer 0（看不到背景球），给它一个与渐变底色协调的清屏色；
  // 主相机画面会被不透明的 BackdropDome 完整覆盖，不会看到这个底色。
  const mirrorBgColor = useMemo(() => new THREE.Color(), []);
  if (backdrop.mode === 'gradient' && backdrop.gradientStops.length > 0) {
    const sorted = [...backdrop.gradientStops].sort((a, b) => a.position - b.position);
    const c0 = new THREE.Color(sorted[0].color);
    const c1 = new THREE.Color(sorted[sorted.length - 1].color);
    mirrorBgColor.copy(c0).lerp(c1, 0.62);
  } else if (backdrop.mode === 'image') {
    mirrorBgColor.set('#9a9894');
  } else {
    mirrorBgColor.set(backdrop.color);
  }

  // scene.background 绝不放 Texture：Texture 会让 WebGLBackground 的内置 boxMesh（renderOrder=0、depthTest=false）
  // 晚于背景穹顶（renderOrder=-1000）绘制并盖掉环境背景/背景球。
  // 非透明态统一给不透明的当前底色 Color 作为兜底下衬（不生成 boxMesh，ContactShadows 离屏渲染会自行置 null 并在 finally 还原），
  // 再由 EnvBackgroundDome / BackdropDome 完整盖满：即使 PMREM 重烘焙或切换间隙某帧穹顶未就绪，也只显示匹配底色而绝不漏透明黑帧。
  // 透明态（预览透明或支持透明格式的导出）仍保持 null + clearAlpha=0，严格保留透明导出 alpha 通道。
  const envMirrorBgColor = useMemo(() => {
    const cyc = HDRI_CYC[environment.preset] ?? HDRI_CYC['studio-soft'];
    return new THREE.Color(cyc.horizon);
  }, [environment.preset]);
  const desiredSceneBg = transparent
    ? null
    : envAsBackground
      ? envMirrorBgColor
      : mirrorBgColor;
  const desiredBgRef = useRef<THREE.Color | null>(null);
  desiredBgRef.current = desiredSceneBg;

  useLayoutEffect(() => {
    // clearAlpha 必须为 0：保证 ContactShadows 离屏渲染的非几何区域 alpha 为 0
    gl.setClearColor(0x000000, 0);
    gl.setClearAlpha(0);
    // 在子组件 <Environment> 布局副作用之后统一覆写，杜绝其 background cleanup 把旧背景还回来
    scene.background = desiredBgRef.current;
  }, [scene, gl, envAsBackground, desiredSceneBg, domeMode, transparent, stage.floor]);

  useFrame(() => {
    // 每帧收敛到当前裁决值：drei ContactShadows 或 Environment 副作用残留都不会污染主画面背景
    if (scene.background !== desiredBgRef.current) {
      scene.background = desiredBgRef.current;
    }
    if (gl.getClearAlpha() !== 0) gl.setClearAlpha(0);
  });

  useEffect(() => {
    return () => {
      scene.background = null;
      gl.setClearAlpha(1);
    };
  }, [scene, gl]);

  const imageAspect = imageAsset && imageAsset.height > 0 ? imageAsset.width / imageAsset.height : 16 / 9;

  // ── 画质分级 ──
  const shadowResolution = quality === 'draft' ? 256 : quality === 'hd' ? 512 : 1024;
  const envResolution = quality === 'draft' ? 256 : 512;
  const dirShadowMapSize = quality === 'hd' ? 1024 : 2048;
  const showSolidFloor = !transparent;

  // ── 直接灯光编排（随预设与环境旋转联动） ──
  const direct = HDRI_DIRECT[environment.preset] ?? HDRI_DIRECT['studio-soft'];
  const lightsRef = useRef<THREE.Group>(null);
  const keyLightRef = useRef<THREE.DirectionalLight>(null);
  const rotRad = THREE.MathUtils.degToRad(environment.rotation);
  const baseRotRadRef = useRef(rotRad);
  baseRotRadRef.current = rotRad;

  useLayoutEffect(() => {
    if (lightsRef.current) lightsRef.current.rotation.y = rotRad;
  }, [rotRad]);

  useEffect(() => {
    return registerPoseApplier((pose) => {
      if (!lightsRef.current) return;
      lightsRef.current.rotation.y =
        pose.envRotation !== undefined ? THREE.MathUtils.degToRad(pose.envRotation) : baseRotRadRef.current;
    });
  }, []);

  useEffect(() => {
    const key = keyLightRef.current;
    if (key && key.shadow.map) {
      key.shadow.map.dispose();
      key.shadow.map = null;
    }
  }, [dirShadowMapSize]);

  // ── 陶土圆台材质：径向 alpha 柔边融入背景，消除硬圆盘外沿与地平线 ──
  const clayMaterial = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      color: stage.floorColor,
      roughness: 0.94,
      metalness: 0,
      transparent: true,
      depthWrite: true,
    });
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = `varying vec2 vDiscLocal;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n vDiscLocal = position.xy;',
      );
      shader.fragmentShader = `varying vec2 vDiscLocal;\n${shader.fragmentShader}`.replace(
        '#include <alphamap_fragment>',
        `#include <alphamap_fragment>
         diffuseColor.a *= (1.0 - smoothstep(0.42, 1.0, length(vDiscLocal) / ${CLAY_RADIUS.toFixed(1)}));`,
      );
    };
    mat.customProgramCacheKey = () => 'vitrine-studio-clay-fade-v1';
    return mat;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => clayMaterial.dispose(), [clayMaterial]);

  useLayoutEffect(() => {
    clayMaterial.color.set(stage.floorColor);
  }, [clayMaterial, stage.floorColor]);

  const clayGeometry = useMemo(() => new THREE.CircleGeometry(CLAY_RADIUS, 96), []);
  useEffect(() => () => clayGeometry.dispose(), [clayGeometry]);

  // ── 镜面地面材质：FBO 与材质由 ManagedReflectorMaterial 持有并完整释放，滑杆仅原地改 uniforms ──
  const reflectiveMeshRef = useRef<THREE.Mesh>(null);
  const reflStrength = clamp01(stage.reflectionStrength, 0.35);
  const reflRough = clamp01(stage.reflectionRoughness, 0.35);

  const lightScale = Number.isFinite(environment.intensity) ? Math.max(0, environment.intensity) : 1;
  const keyShadowEnabled = quality !== 'draft' && direct.castKeyShadow;

  return (
    <group name="stage-rig">
      <HdriEnvironment
        preset={environment.preset}
        intensity={environment.intensity}
        rotation={environment.rotation}
        background={envAsBackground}
        backgroundBlur={environment.backgroundBlur}
        resolution={envResolution}
        layer={STAGE_LAYER_BACKDROP}
      />

      <group ref={lightsRef} name="studio-direct-lights">
        {/* 主柔光：塑造体积与柔和落影 */}
        <directionalLight
          ref={keyLightRef}
          position={direct.key.position}
          color={direct.key.color}
          intensity={direct.key.intensity * lightScale}
          castShadow={keyShadowEnabled}
          shadow-mapSize-width={dirShadowMapSize}
          shadow-mapSize-height={dirShadowMapSize}
          shadow-bias={-0.0002}
          shadow-normalBias={0.04}
          shadow-radius={4}
          shadow-camera-left={-90}
          shadow-camera-right={90}
          shadow-camera-top={90}
          shadow-camera-bottom={-90}
          shadow-camera-near={1}
          shadow-camera-far={360}
        />
        {/* 前侧柔补：提亮暗部、避免金属与屏幕死黑 */}
        <directionalLight
          position={direct.fill.position}
          color={direct.fill.color}
          intensity={direct.fill.intensity * lightScale}
        />
        {/* 双侧轮廓光：勾勒金属边缘与产品剪影 */}
        <directionalLight
          position={direct.rimA.position}
          color={direct.rimA.color}
          intensity={direct.rimA.intensity * lightScale}
        />
        <directionalLight
          position={direct.rimB.position}
          color={direct.rimB.color}
          intensity={direct.rimB.intensity * lightScale}
        />
      </group>

      {domeMode !== null && (
        <BackdropDome
          backdrop={backdrop}
          shaderMode={domeMode}
          texture={bgTexture}
          imageAspect={imageAspect}
          layer={STAGE_LAYER_BACKDROP}
        />
      )}

      {/* ── 地面 ── */}
      {stage.floor === 'shadow' && (
        <ContactShadowPlane
          floorY={floorY}
          opacity={stage.shadowOpacity}
          blur={stage.shadowBlur}
          resolution={shadowResolution}
        />
      )}

      {stage.floor === 'reflective' && showSolidFloor && (
        <group name="stage-floor-reflective">
          <mesh
            ref={reflectiveMeshRef}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, floorY, 0]}
            receiveShadow
            raycast={() => null}
          >
            <planeGeometry args={[900, 900]} />
            <ManagedReflectorMaterial
              meshRef={reflectiveMeshRef}
              resolution={1024}
              blur={MIRROR_BLUR}
              mixBlur={0.6 + reflRough * 1.2}
              mixStrength={1}
              mirror={Math.min(1, reflStrength * 1.3)}
              roughness={Math.max(0.04, reflRough * 0.85)}
              metalness={0}
              color={stage.floorColor}
              depthScale={0}
              minDepthThreshold={1}
              maxDepthThreshold={1}
            />
          </mesh>
          <ContactShadowPlane
            floorY={floorY}
            opacity={stage.shadowOpacity * 0.72}
            blur={stage.shadowBlur}
            resolution={shadowResolution}
          />
        </group>
      )}

      {stage.floor === 'clay' && showSolidFloor && (
        <group name="stage-floor-clay">
          <mesh
            geometry={clayGeometry}
            material={clayMaterial}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, floorY, 0]}
            receiveShadow
            renderOrder={-1}
            raycast={() => null}
          />
          <ContactShadowPlane
            floorY={floorY}
            opacity={stage.shadowOpacity}
            blur={stage.shadowBlur}
            resolution={shadowResolution}
          />
        </group>
      )}
    </group>
  );
}
