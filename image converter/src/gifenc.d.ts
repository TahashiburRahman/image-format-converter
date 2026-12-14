declare module 'gifenc' {
  export function quantize(rgba: Uint8Array, maxColors: number, options: { format: 'rgba4444'; oneBitAlpha: number; clearAlpha: boolean }): number[][];
  export function applyPalette(rgba: Uint8Array, palette: number[][], format: 'rgba4444'): Uint8Array;
  export function GIFEncoder(): {
    writeFrame(indices: Uint8Array, width: number, height: number, options: { palette: number[][]; transparent: boolean; transparentIndex: number }): void;
    finish(): void;
    bytes(): Uint8Array;
  };
}
