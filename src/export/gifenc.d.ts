/**
 * gifenc@1.0.3 未附带类型声明，这里按 node_modules/gifenc/src 的真实导出补齐。
 */
declare module 'gifenc' {
  export type GifPixelFormat = 'rgb565' | 'rgb444' | 'rgba4444';

  export interface QuantizeOptions {
    format?: GifPixelFormat;
    clearAlpha?: boolean;
    clearAlphaColor?: number;
    clearAlphaThreshold?: number;
    oneBitAlpha?: boolean | number;
    useSqrt?: boolean;
  }

  export interface PrequantizeOptions {
    roundRGB?: number;
    roundAlpha?: number;
    oneBitAlpha?: boolean | number | null;
  }

  export interface GifWriteFrameOptions {
    palette?: number[][] | null;
    first?: boolean;
    transparent?: boolean;
    transparentIndex?: number;
    /** 毫秒 */
    delay?: number;
    /** -1 = 仅一次，0 = 无限循环，>0 = 循环次数 */
    repeat?: number;
    colorDepth?: number;
    dispose?: number;
  }

  export interface GifEncoderInstance {
    reset(): void;
    finish(): void;
    bytes(): Uint8Array;
    bytesView(): Uint8Array;
    readonly buffer: ArrayBuffer;
    writeHeader(): void;
    writeFrame(index: Uint8Array, width: number, height: number, opts?: GifWriteFrameOptions): void;
  }

  export function GIFEncoder(opt?: { initialCapacity?: number; auto?: boolean }): GifEncoderInstance;
  export function quantize(
    rgba: Uint8Array | Uint8ClampedArray,
    maxColors: number,
    opts?: QuantizeOptions,
  ): number[][];
  export function applyPalette(
    rgba: Uint8Array | Uint8ClampedArray,
    palette: number[][],
    format?: GifPixelFormat,
  ): Uint8Array;
  export function prequantize(
    rgba: Uint8Array | Uint8ClampedArray,
    opts?: PrequantizeOptions,
  ): void;
  export function nearestColorIndex(palette: number[][], color: number[]): number;
  export function nearestColor(palette: number[][], color: number[]): number[];
  export function nearestColorIndexWithDistance(palette: number[][], color: number[]): [number, number];
  export function snapColorsToPalette(palette: number[][], knownColors: number[][], threshold?: number): void;

  export default GIFEncoder;
}
