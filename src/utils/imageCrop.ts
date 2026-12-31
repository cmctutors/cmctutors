import { estimateDataUrlBytes } from './imageCompress';

export type RightAngleRotation = 0 | 90 | 180 | 270;

export const MIN_CROP_ZOOM = 1;
export const MAX_CROP_ZOOM = 3;
export const DEFAULT_AVATAR_OUTPUT_SIZE = 420;
export const DEFAULT_AVATAR_MAX_BYTES = 90_000;

export interface SquareCropMetrics {
  rotationDeg: RightAngleRotation;
  rotatedW: number;
  rotatedH: number;
  baseScale: number;
  scale: number;
  zoom: number;
  drawW: number;
  drawH: number;
  maxOffsetX: number;
  maxOffsetY: number;
  clampedX: number;
  clampedY: number;
}

export interface SquareCropRenderOptions {
  outputSize?: number;
  zoom: number;
  /** Pan offset X as a fraction of the crop frame size (e.g. px / previewSize). */
  offsetXRatio: number;
  /** Pan offset Y as a fraction of the crop frame size (e.g. px / previewSize). */
  offsetYRatio: number;
  rotationDeg?: number;
  targetMaxBytes?: number;
  initialQuality?: number;
}

export interface SquareCropResult {
  dataUrl: string;
  sizeBytes: number;
  width: number;
  height: number;
}

export function normalizeRotationDeg(deg = 0): RightAngleRotation {
  const normalized = ((Math.round(deg / 90) * 90) % 360 + 360) % 360;
  return (normalized === 90 || normalized === 180 || normalized === 270
    ? normalized
    : 0) as RightAngleRotation;
}

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return MIN_CROP_ZOOM;
  return Math.min(MAX_CROP_ZOOM, Math.max(MIN_CROP_ZOOM, zoom));
}

export function getRotatedDimensions(
  naturalWidth: number,
  naturalHeight: number,
  rotationDeg = 0
): { width: number; height: number; rotationDeg: RightAngleRotation } {
  const rot = normalizeRotationDeg(rotationDeg);
  const safeW = Math.max(1, naturalWidth);
  const safeH = Math.max(1, naturalHeight);
  if (rot === 90 || rot === 270) {
    return { width: safeH, height: safeW, rotationDeg: rot };
  }
  return { width: safeW, height: safeH, rotationDeg: rot };
}

/**
 * Computes cover-fit 1:1 crop transform metrics so the rotated/zoomed image
 * always completely fills the square viewport with zero empty margins.
 */
export function computeSquareCropMetrics(
  naturalWidth: number,
  naturalHeight: number,
  cropSize: number,
  zoom: number,
  offsetX: number,
  offsetY: number,
  rotationDeg = 0
): SquareCropMetrics {
  const safeCropSize = Math.max(1, cropSize);
  const { width: rotatedW, height: rotatedH, rotationDeg: rot } = getRotatedDimensions(
    naturalWidth,
    naturalHeight,
    rotationDeg
  );
  const safeZoom = clampZoom(zoom);
  const baseScale = Math.max(safeCropSize / rotatedW, safeCropSize / rotatedH);
  const scale = baseScale * safeZoom;
  const drawW = rotatedW * scale;
  const drawH = rotatedH * scale;
  const maxOffsetX = Math.max(0, (drawW - safeCropSize) / 2);
  const maxOffsetY = Math.max(0, (drawH - safeCropSize) / 2);

  const safeOffsetX = Number.isFinite(offsetX) ? offsetX : 0;
  const safeOffsetY = Number.isFinite(offsetY) ? offsetY : 0;
  const clampedX = Math.min(maxOffsetX, Math.max(-maxOffsetX, safeOffsetX)) || 0;
  const clampedY = Math.min(maxOffsetY, Math.max(-maxOffsetY, safeOffsetY)) || 0;

  return {
    rotationDeg: rot,
    rotatedW,
    rotatedH,
    baseScale,
    scale,
    zoom: safeZoom,
    drawW,
    drawH,
    maxOffsetX,
    maxOffsetY,
    clampedX,
    clampedY,
  };
}

export function drawSquareCropOnCanvas(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  cropSize: number,
  zoom: number,
  offsetXRatio: number,
  offsetYRatio: number,
  rotationDeg = 0
): SquareCropMetrics {
  const metrics = computeSquareCropMetrics(
    image.naturalWidth,
    image.naturalHeight,
    cropSize,
    zoom,
    offsetXRatio * cropSize,
    offsetYRatio * cropSize,
    rotationDeg
  );

  ctx.save();
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, cropSize, cropSize);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(cropSize / 2 + metrics.clampedX, cropSize / 2 + metrics.clampedY);
  if (metrics.rotationDeg !== 0) {
    ctx.rotate((metrics.rotationDeg * Math.PI) / 180);
  }
  ctx.scale(metrics.scale, metrics.scale);
  ctx.drawImage(
    image,
    -image.naturalWidth / 2,
    -image.naturalHeight / 2,
    image.naturalWidth,
    image.naturalHeight
  );
  ctx.restore();

  return metrics;
}

export function renderSquareCropToDataUrl(
  image: HTMLImageElement,
  options: SquareCropRenderOptions
): SquareCropResult {
  const outputSize = Math.max(64, Math.round(options.outputSize ?? DEFAULT_AVATAR_OUTPUT_SIZE));
  const targetMaxBytes = options.targetMaxBytes ?? DEFAULT_AVATAR_MAX_BYTES;
  const rotationDeg = options.rotationDeg ?? 0;

  const canvas = document.createElement('canvas');
  canvas.width = outputSize;
  canvas.height = outputSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas context unavailable.');
  }

  drawSquareCropOnCanvas(
    ctx,
    image,
    outputSize,
    options.zoom,
    options.offsetXRatio,
    options.offsetYRatio,
    rotationDeg
  );

  let quality = options.initialQuality ?? 0.86;
  let dataUrl = canvas.toDataURL('image/jpeg', quality);
  let sizeBytes = estimateDataUrlBytes(dataUrl);

  while (sizeBytes > targetMaxBytes && quality > 0.36) {
    quality = Math.max(0.34, Number((quality - 0.08).toFixed(2)));
    dataUrl = canvas.toDataURL('image/jpeg', quality);
    sizeBytes = estimateDataUrlBytes(dataUrl);
  }

  let finalSize = outputSize;
  if (sizeBytes > targetMaxBytes) {
    finalSize = Math.max(240, Math.round(outputSize * 0.76));
    canvas.width = finalSize;
    canvas.height = finalSize;
    const shrinkCtx = canvas.getContext('2d');
    if (shrinkCtx) {
      drawSquareCropOnCanvas(
        shrinkCtx,
        image,
        finalSize,
        options.zoom,
        options.offsetXRatio,
        options.offsetYRatio,
        rotationDeg
      );
      dataUrl = canvas.toDataURL('image/jpeg', 0.68);
      sizeBytes = estimateDataUrlBytes(dataUrl);
    }
  }

  return {
    dataUrl,
    sizeBytes,
    width: finalSize,
    height: finalSize,
  };
}

export async function loadImageFromSrc(src: string): Promise<HTMLImageElement> {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    if (/^https?:\/\//i.test(src)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      if (img.naturalWidth < 1 || img.naturalHeight < 1) {
        reject(new Error('Invalid image dimensions.'));
        return;
      }
      resolve(img);
    };
    img.onerror = () => reject(new Error('Could not load this image for cropping.'));
    img.src = src;
  });
}

export async function readFileAsDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Only image files are supported.');
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}
