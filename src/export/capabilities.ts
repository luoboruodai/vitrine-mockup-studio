import type { VideoFormat } from '@/types/scene';

/** 与 CONTRACTS §3.5 一致的视频格式支持矩阵 */
export interface VideoFormatSupport {
  mp4: boolean;
  webm: boolean;
  gif: boolean;
  transparentWebm: boolean;
}

/** mediabunny 的 VideoCodec 子集（本工具实际会编码的几种） */
export type MuxVideoCodec = 'avc' | 'vp9' | 'av1' | 'vp8';

export interface ResolvedVideoConfig {
  /** mediabunny `EncodedVideoPacketSource` 使用的 codec id */
  muxCodec: MuxVideoCodec;
  /** 传给 WebCodecs `VideoEncoder.configure` 的完整配置 */
  encoderConfig: VideoEncoderConfig;
  /** 人类可读的编码说明（用于日志与报错） */
  label: string;
}

// ── H.264 / VP9 / AV1 级别表（与 ITU-T H.264 Table A-1、VP9、AV1 规范一致） ──

const AVC_LEVELS: { maxMacroblocks: number; maxBitrate: number; level: number }[] = [
  { maxMacroblocks: 99, maxBitrate: 64_000, level: 0x0a },
  { maxMacroblocks: 396, maxBitrate: 192_000, level: 0x0b },
  { maxMacroblocks: 396, maxBitrate: 384_000, level: 0x0c },
  { maxMacroblocks: 396, maxBitrate: 768_000, level: 0x0d },
  { maxMacroblocks: 396, maxBitrate: 2_000_000, level: 0x14 },
  { maxMacroblocks: 792, maxBitrate: 4_000_000, level: 0x15 },
  { maxMacroblocks: 1620, maxBitrate: 4_000_000, level: 0x16 },
  { maxMacroblocks: 1620, maxBitrate: 10_000_000, level: 0x1e },
  { maxMacroblocks: 3600, maxBitrate: 14_000_000, level: 0x1f },
  { maxMacroblocks: 5120, maxBitrate: 20_000_000, level: 0x20 },
  { maxMacroblocks: 8192, maxBitrate: 20_000_000, level: 0x28 },
  { maxMacroblocks: 8192, maxBitrate: 50_000_000, level: 0x29 },
  { maxMacroblocks: 8704, maxBitrate: 50_000_000, level: 0x2a },
  { maxMacroblocks: 22080, maxBitrate: 135_000_000, level: 0x32 },
  { maxMacroblocks: 36864, maxBitrate: 240_000_000, level: 0x33 },
  { maxMacroblocks: 36864, maxBitrate: 240_000_000, level: 0x34 },
  { maxMacroblocks: 139264, maxBitrate: 240_000_000, level: 0x3c },
  { maxMacroblocks: 139264, maxBitrate: 480_000_000, level: 0x3d },
  { maxMacroblocks: 139264, maxBitrate: 800_000_000, level: 0x3e },
];

const VP9_LEVELS: { maxPictureSize: number; maxBitrate: number; level: number }[] = [
  { maxPictureSize: 36_864, maxBitrate: 200_000, level: 10 },
  { maxPictureSize: 73_728, maxBitrate: 800_000, level: 11 },
  { maxPictureSize: 122_880, maxBitrate: 1_800_000, level: 20 },
  { maxPictureSize: 245_760, maxBitrate: 3_600_000, level: 21 },
  { maxPictureSize: 552_960, maxBitrate: 7_200_000, level: 30 },
  { maxPictureSize: 983_040, maxBitrate: 12_000_000, level: 31 },
  { maxPictureSize: 2_228_224, maxBitrate: 18_000_000, level: 40 },
  { maxPictureSize: 2_228_224, maxBitrate: 30_000_000, level: 41 },
  { maxPictureSize: 8_912_896, maxBitrate: 60_000_000, level: 50 },
  { maxPictureSize: 8_912_896, maxBitrate: 120_000_000, level: 51 },
  { maxPictureSize: 8_912_896, maxBitrate: 180_000_000, level: 52 },
  { maxPictureSize: 35_651_584, maxBitrate: 180_000_000, level: 60 },
  { maxPictureSize: 35_651_584, maxBitrate: 240_000_000, level: 61 },
  { maxPictureSize: 35_651_584, maxBitrate: 480_000_000, level: 62 },
];

const AV1_LEVELS: {
  maxPictureSize: number;
  maxHSize: number;
  maxVSize: number;
  maxBitrate: number;
  tier: 'M' | 'H';
  level: number;
}[] = [
  { maxPictureSize: 147_456, maxHSize: 2048, maxVSize: 1152, maxBitrate: 1_500_000, tier: 'M', level: 0 },
  { maxPictureSize: 278_784, maxHSize: 2816, maxVSize: 1584, maxBitrate: 3_000_000, tier: 'M', level: 1 },
  { maxPictureSize: 665_856, maxHSize: 4352, maxVSize: 2448, maxBitrate: 6_000_000, tier: 'M', level: 4 },
  { maxPictureSize: 1_065_024, maxHSize: 5504, maxVSize: 3096, maxBitrate: 10_000_000, tier: 'M', level: 5 },
  { maxPictureSize: 2_359_296, maxHSize: 6144, maxVSize: 3456, maxBitrate: 12_000_000, tier: 'M', level: 8 },
  { maxPictureSize: 2_359_296, maxHSize: 6144, maxVSize: 3456, maxBitrate: 20_000_000, tier: 'M', level: 9 },
  { maxPictureSize: 8_912_896, maxHSize: 8192, maxVSize: 4352, maxBitrate: 30_000_000, tier: 'M', level: 12 },
  { maxPictureSize: 8_912_896, maxHSize: 8192, maxVSize: 4352, maxBitrate: 40_000_000, tier: 'M', level: 13 },
  { maxPictureSize: 8_912_896, maxHSize: 8192, maxVSize: 4352, maxBitrate: 60_000_000, tier: 'M', level: 14 },
  { maxPictureSize: 8_912_896, maxHSize: 8192, maxVSize: 4352, maxBitrate: 160_000_000, tier: 'M', level: 15 },
  { maxPictureSize: 35_651_584, maxHSize: 16_384, maxVSize: 8704, maxBitrate: 60_000_000, tier: 'M', level: 16 },
  { maxPictureSize: 35_651_584, maxHSize: 16_384, maxVSize: 8704, maxBitrate: 160_000_000, tier: 'M', level: 17 },
];

const pad2 = (n: number): string => n.toString().padStart(2, '0');
const hex2 = (n: number): string => n.toString(16).padStart(2, '0');

/**
 * 按分辨率 / 帧率 / 质量估算目标码率（bps）。
 * quality ∈ [0, 1] 线性映射到每像素比特数 0.05 ~ 0.15。
 */
export function estimateVideoBitrate(
  width: number,
  height: number,
  fps: number,
  quality: number,
): number {
  const q = Number.isFinite(quality) ? Math.min(1, Math.max(0, quality)) : 0.85;
  const bpp = 0.05 + q * 0.1;
  const raw = width * height * Math.max(1, fps) * bpp;
  return Math.round(Math.min(120_000_000, Math.max(500_000, raw)));
}

/** 按宏块数与码率为 H.264 挑选级别，并给出 High / Main / Constrained Baseline 候选 */
function avcCodecCandidates(width: number, height: number, bitrate: number): string[] {
  const mbs = Math.ceil(width / 16) * Math.ceil(height / 16);
  const info =
    AVC_LEVELS.find((l) => mbs <= l.maxMacroblocks && bitrate <= l.maxBitrate) ??
    AVC_LEVELS[AVC_LEVELS.length - 1];
  const lv = hex2(info.level);
  return [
    `avc1.6400${lv}`, // High Profile（如 1080p → avc1.640028）
    `avc1.4d00${lv}`, // Main Profile
    `avc1.42e0${lv}`, // Constrained Baseline
  ];
}

/** 按像素数与码率为 VP9 挑选级别（Profile 0, 8-bit） */
function vp9CodecString(width: number, height: number, bitrate: number): string {
  const pixels = width * height;
  const info =
    VP9_LEVELS.find((l) => pixels <= l.maxPictureSize && bitrate <= l.maxBitrate) ??
    VP9_LEVELS[VP9_LEVELS.length - 1];
  return `vp09.00.${pad2(info.level)}.08`;
}

/** 按像素数与码率为 AV1 挑选级别（Main Profile, 8-bit） */
function av1CodecString(width: number, height: number, bitrate: number): string {
  const pixels = width * height;
  const info =
    AV1_LEVELS.find(
      (l) =>
        pixels <= l.maxPictureSize &&
        width <= l.maxHSize &&
        height <= l.maxVSize &&
        bitrate <= l.maxBitrate,
    ) ?? AV1_LEVELS[AV1_LEVELS.length - 1];
  return `av01.0.${pad2(info.level)}${info.tier}.08`;
}

export function hasWebCodecs(): boolean {
  return (
    typeof VideoEncoder !== 'undefined' &&
    typeof VideoFrame !== 'undefined' &&
    typeof VideoEncoder.isConfigSupported === 'function'
  );
}

async function isSupported(config: VideoEncoderConfig): Promise<boolean> {
  if (!hasWebCodecs()) return false;
  try {
    const res = await VideoEncoder.isConfigSupported(config);
    return Boolean(res.supported);
  } catch {
    return false;
  }
}

/**
 * 为指定容器格式挑选当前环境可用的编码配置（会真实调用 `VideoEncoder.isConfigSupported`）。
 * 找不到可用配置时返回 `null`，由调用方拼装中文报错。
 */
export async function resolveVideoConfig(params: {
  format: Exclude<VideoFormat, 'gif'>;
  width: number;
  height: number;
  fps: number;
  bitrate: number;
  transparent: boolean;
}): Promise<ResolvedVideoConfig | null> {
  const { format, width, height, fps, bitrate, transparent } = params;
  if (!hasWebCodecs()) return null;

  const base: Omit<VideoEncoderConfig, 'codec'> = {
    width,
    height,
    bitrate,
    framerate: fps,
    latencyMode: 'quality',
    bitrateMode: 'variable',
    hardwareAcceleration: 'no-preference',
  };

  if (format === 'mp4') {
    for (const codec of avcCodecCandidates(width, height, bitrate)) {
      // 关键：avc.format = 'avc' 让 WebCodecs 输出 AVCC（长度前缀）而非 Annex B，
      // 与 mediabunny MP4 封装器的预期一致。
      const encoderConfig: VideoEncoderConfig = { ...base, codec, avc: { format: 'avc' } };
      if (await isSupported(encoderConfig)) {
        return { muxCodec: 'avc', encoderConfig, label: `H.264 (${codec})` };
      }
    }
    return null;
  }

  // WebM：透明通道优先 VP9（通过独立的 alpha 编码器 + mediabunny sideData.alpha 写入 WebM AlphaMode）
  if (transparent) {
    const codec = vp9CodecString(width, height, bitrate);
    const encoderConfig: VideoEncoderConfig = { ...base, codec };
    if (await isSupported(encoderConfig)) {
      return { muxCodec: 'vp9', encoderConfig, label: `VP9 + Alpha (${codec})` };
    }
    return null;
  }

  const vp9 = vp9CodecString(width, height, bitrate);
  const vp9Config: VideoEncoderConfig = { ...base, codec: vp9 };
  if (await isSupported(vp9Config)) {
    return { muxCodec: 'vp9', encoderConfig: vp9Config, label: `VP9 (${vp9})` };
  }

  const av1 = av1CodecString(width, height, bitrate);
  const av1Config: VideoEncoderConfig = { ...base, codec: av1 };
  if (await isSupported(av1Config)) {
    return { muxCodec: 'av1', encoderConfig: av1Config, label: `AV1 (${av1})` };
  }

  const vp8Config: VideoEncoderConfig = { ...base, codec: 'vp8' };
  if (await isSupported(vp8Config)) {
    return { muxCodec: 'vp8', encoderConfig: vp8Config, label: 'VP8 (vp8)' };
  }

  return null;
}

// ── 格式能力探测（带缓存） ──

let cachedSupport: VideoFormatSupport | null = null;
let probePromise: Promise<VideoFormatSupport> | null = null;

const OPTIMISTIC_FALLBACK: VideoFormatSupport = {
  mp4: hasWebCodecs(),
  webm: hasWebCodecs(),
  gif: true,
  transparentWebm: hasWebCodecs(),
};

/**
 * 真实探测当前环境支持的视频封装/编码组合（结果缓存）。
 * 探测基准：1920×1080 @ 30fps。
 */
export function probeVideoFormats(force = false): Promise<VideoFormatSupport> {
  if (!force && cachedSupport) return Promise.resolve(cachedSupport);
  if (!force && probePromise) return probePromise;

  probePromise = (async (): Promise<VideoFormatSupport> => {
    if (!hasWebCodecs()) {
      cachedSupport = { mp4: false, webm: false, gif: true, transparentWebm: false };
      return cachedSupport;
    }
    const common = { width: 1920, height: 1080, fps: 30, bitrate: 8_000_000 };
    const [mp4, webm, transparentWebm] = await Promise.all([
      resolveVideoConfig({ ...common, format: 'mp4', transparent: false }),
      resolveVideoConfig({ ...common, format: 'webm', transparent: false }),
      resolveVideoConfig({ ...common, format: 'webm', transparent: true }),
    ]);
    cachedSupport = {
      mp4: mp4 !== null,
      webm: webm !== null,
      gif: true,
      transparentWebm: transparentWebm !== null,
    };
    return cachedSupport;
  })().finally(() => {
    probePromise = null;
  });

  return probePromise;
}

/**
 * 同步获取视频格式支持矩阵（CONTRACTS §3.5）。
 *
 * 首次调用时若异步探测尚未完成，先返回基于 WebCodecs 可用性的乐观估计，
 * 同时在后台触发真实探测并缓存；UI 若需要精确值可 `await probeVideoFormats()`。
 */
export function getSupportedVideoFormats(): VideoFormatSupport {
  if (cachedSupport) return cachedSupport;
  void probeVideoFormats().catch(() => {
    // 探测失败时保留乐观值，避免阻塞 UI
  });
  return OPTIMISTIC_FALLBACK;
}
