export type VineSpecies = 'ivy' | 'pea' | 'bell';
export type VineLayout = 'frame' | 'text' | 'sprig';
export type VineAppearance = 'dark' | 'light' | 'eink';

export interface VineOptions {
  species?: VineSpecies;
  layout?: VineLayout;
  appearance?: VineAppearance;
  /** Growth from 0 (bare) through 1 (mature). Defaults to 1. */
  growth?: number;
  /** Logical dimensions in CSS pixels; default to the canvas client size. */
  width?: number;
  height?: number;
  /** Backing-store pixels per CSS pixel, capped at 3. Use 1 for exact-size exports. */
  pixelRatio?: number;
  /** Integer variation in leaf markings and placement within the specimen. */
  seed?: number;
}

/** Clear the canvas and draw one growth stage. Requires a browser canvas. */
export function drawVine(canvas: HTMLCanvasElement, options?: VineOptions): void;
/** Encode an e-ink drawing as an opaque, 1-bit grayscale PNG on white paper. */
export function encodeInkPng(canvas: HTMLCanvasElement): Promise<Blob>;
