declare module 'gifenc' {
  export function quantize(rgba: Uint8Array, maxColors: number,
    options: { format: 'rgba4444' | 'rgb565'; oneBitAlpha?: number; clearAlpha?: boolean }): number[][];
  export function applyPalette(rgba: Uint8Array, palette: number[][], format: 'rgba4444' | 'rgb565'): Uint8Array;
  export function GIFEncoder(): {
    writeFrame(indices: Uint8Array, width: number, height: number, options: {
      palette: number[][]; transparent: boolean; transparentIndex: number; delay?: number; repeat?: number; dispose?: number;
    }): void;
    finish(): void;
    bytes(): Uint8Array;
    bytesView(): Uint8Array;
  };
}
