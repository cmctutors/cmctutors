import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Minus, Plus, RotateCcw, RotateCw, X, ZoomIn } from 'lucide-react';
import { Language } from '../types';
import {
  DEFAULT_AVATAR_MAX_BYTES,
  DEFAULT_AVATAR_OUTPUT_SIZE,
  MAX_CROP_ZOOM,
  MIN_CROP_ZOOM,
  clampZoom,
  computeSquareCropMetrics,
  drawSquareCropOnCanvas,
  loadImageFromSrc,
  normalizeRotationDeg,
  readFileAsDataUrl,
  renderSquareCropToDataUrl,
} from '../utils/imageCrop';
import { formatBytes } from '../utils/imageCompress';

interface ImageCropModalProps {
  open: boolean;
  file: File | null;
  imageSrc?: string | null;
  lang?: Language;
  outputSize?: number;
  maxBytes?: number;
  onCancel: () => void;
  onApply: (dataUrl: string, meta: { width: number; height: number; sizeBytes: number }) => void;
}

const PREVIEW_LOGICAL_SIZE = 320;

export const ImageCropModal: React.FC<ImageCropModalProps> = ({
  open,
  file,
  imageSrc = null,
  lang = 'en',
  outputSize = DEFAULT_AVATAR_OUTPUT_SIZE,
  maxBytes = DEFAULT_AVATAR_MAX_BYTES,
  onCancel,
  onApply,
}) => {
  const bn = lang === 'bn';
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originRatioX: number;
    originRatioY: number;
    boxSize: number;
  } | null>(null);

  const [loadedImg, setLoadedImg] = useState<HTMLImageElement | null>(null);
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offsetXRatio, setOffsetXRatio] = useState(0);
  const [offsetYRatio, setOffsetYRatio] = useState(0);
  const [rotationDeg, setRotationDeg] = useState(0);
  const [dragging, setDragging] = useState(false);

  // Lock background scroll and allow Escape to close
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onCancel]);

  // Load selected file or existing image URL into an HTMLImageElement
  useEffect(() => {
    if (!open) {
      setLoadedImg(null);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    setZoom(1);
    setOffsetXRatio(0);
    setOffsetYRatio(0);
    setRotationDeg(0);

    (async () => {
      try {
        const src = file ? await readFileAsDataUrl(file) : imageSrc;
        if (!src) {
          throw new Error(bn ? 'কোনো ছবি পাওয়া যায়নি।' : 'No image selected.');
        }
        const img = await loadImageFromSrc(src);
        if (!cancelled) {
          setLoadedImg(img);
        }
      } catch (err) {
        if (!cancelled) {
          setLoadedImg(null);
          setError(
            err instanceof Error
              ? err.message
              : bn
                ? 'ছবি লোড করা যায়নি।'
                : 'Could not load image.'
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, file, imageSrc, bn]);

  const clampRatios = useCallback(
    (img: HTMLImageElement, nextZoom: number, rx: number, ry: number, rot: number) => {
      const m = computeSquareCropMetrics(
        img.naturalWidth,
        img.naturalHeight,
        PREVIEW_LOGICAL_SIZE,
        nextZoom,
        rx * PREVIEW_LOGICAL_SIZE,
        ry * PREVIEW_LOGICAL_SIZE,
        rot
      );
      return {
        x: m.clampedX / PREVIEW_LOGICAL_SIZE,
        y: m.clampedY / PREVIEW_LOGICAL_SIZE,
      };
    },
    []
  );

  // Redraw crisp HiDPI 1:1 preview canvas whenever transform changes
  useEffect(() => {
    if (!open || !loadedImg || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const backingSize = Math.round(PREVIEW_LOGICAL_SIZE * dpr);
    if (canvas.width !== backingSize || canvas.height !== backingSize) {
      canvas.width = backingSize;
      canvas.height = backingSize;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawSquareCropOnCanvas(
      ctx,
      loadedImg,
      PREVIEW_LOGICAL_SIZE,
      zoom,
      offsetXRatio,
      offsetYRatio,
      rotationDeg
    );
    ctx.restore();
  }, [open, loadedImg, zoom, offsetXRatio, offsetYRatio, rotationDeg]);

  const handleZoomChange = (nextRaw: number) => {
    const nextZoom = clampZoom(nextRaw);
    setZoom(nextZoom);
    if (loadedImg) {
      const clamped = clampRatios(loadedImg, nextZoom, offsetXRatio, offsetYRatio, rotationDeg);
      setOffsetXRatio(clamped.x);
      setOffsetYRatio(clamped.y);
    }
  };

  const handleRotate = () => {
    const nextRot = normalizeRotationDeg(rotationDeg + 90);
    setRotationDeg(nextRot);
    if (loadedImg) {
      const clamped = clampRatios(loadedImg, zoom, 0, 0, nextRot);
      setOffsetXRatio(clamped.x);
      setOffsetYRatio(clamped.y);
    }
  };

  const handleReset = () => {
    setZoom(1);
    setOffsetXRatio(0);
    setOffsetYRatio(0);
    setRotationDeg(0);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!loadedImg || loading || applying) return;
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originRatioX: offsetXRatio,
      originRatioY: offsetYRatio,
      boxSize: Math.max(1, rect.width),
    };
    setDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId || !loadedImg) return;
    const dxRatio = (e.clientX - drag.startX) / drag.boxSize;
    const dyRatio = (e.clientY - drag.startY) / drag.boxSize;
    const clamped = clampRatios(
      loadedImg,
      zoom,
      drag.originRatioX + dxRatio,
      drag.originRatioY + dyRatio,
      rotationDeg
    );
    setOffsetXRatio(clamped.x);
    setOffsetYRatio(clamped.y);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === e.pointerId) {
      dragRef.current = null;
      setDragging(false);
    }
  };

  const handleApply = () => {
    if (!loadedImg || applying) return;
    setApplying(true);
    setError(null);
    try {
      const result = renderSquareCropToDataUrl(loadedImg, {
        outputSize,
        zoom,
        offsetXRatio,
        offsetYRatio,
        rotationDeg,
        targetMaxBytes: maxBytes,
      });
      onApply(result.dataUrl, {
        width: result.width,
        height: result.height,
        sizeBytes: result.sizeBytes,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : bn
            ? 'ছবি ক্রপ করা যায়নি।'
            : 'Could not crop image.'
      );
    } finally {
      setApplying(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1c241e]/55 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="crop-modal-title"
      data-testid="image-crop-modal"
    >
      <div className="w-full max-w-md rounded-3xl bg-[#f6f3eb] border border-[var(--border-glass)] shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[var(--border-glass)]">
          <div>
            <h2
              id="crop-modal-title"
              className="font-display text-lg font-bold text-[var(--text-primary)] leading-tight"
            >
              {bn ? 'প্রোফাইল ছবি রিসাইজ (1:1)' : 'Resize Profile Photo (1:1)'}
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              {bn
                ? 'টেনে পজিশন ঠিক করুন এবং জুম করে সেভ করুন।'
                : 'Drag to reposition, zoom to fit, and apply square crop.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label={bn ? 'বন্ধ করুন' : 'Close cropper'}
            className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[var(--text-secondary)] hover:bg-black/5 cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto">
          {error ? (
            <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-6 text-center text-sm text-red-700">
              {error}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2.5">
              <div
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className={`relative w-full max-w-[300px] sm:max-w-[320px] aspect-square rounded-2xl overflow-hidden border-2 border-[var(--accent)]/60 bg-white touch-none select-none shadow-inner ${
                  dragging ? 'cursor-grabbing' : 'cursor-grab'
                }`}
                aria-label={bn ? '1:1 ক্রপ প্রিভিউ এরিয়া' : '1:1 crop preview area'}
              >
                {loading && (
                  <div className="absolute inset-0 flex items-center justify-center bg-[#f6f3eb] text-xs font-medium text-[var(--text-muted)]">
                    {bn ? 'ছবি লোড হচ্ছে...' : 'Loading image...'}
                  </div>
                )}
                <canvas
                  ref={canvasRef}
                  className="block w-full h-full pointer-events-none"
                />
                {/* Subtle rule-of-thirds overlay */}
                {loadedImg && !loading && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    style={{
                      backgroundImage:
                        'linear-gradient(to right, rgba(255,255,255,0.38) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.38) 1px, transparent 1px)',
                      backgroundSize: '33.333% 33.333%',
                    }}
                  />
                )}
              </div>

              <div className="flex items-center justify-between w-full max-w-[300px] sm:max-w-[320px] text-[11px] font-medium text-[var(--text-muted)] tabular-nums">
                <span>
                  1:1 · {outputSize}×{outputSize} px
                </span>
                <span>
                  {bn ? `সর্বোচ্চ ${formatBytes(maxBytes)}` : `Auto ≤ ${formatBytes(maxBytes)}`}
                </span>
              </div>
            </div>
          )}

          {/* Zoom slider */}
          {!error && (
            <div className="space-y-2.5 pt-1">
              <div className="flex items-center justify-between text-xs font-medium text-[var(--text-secondary)]">
                <span className="inline-flex items-center gap-1.5">
                  <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{bn ? 'জুম' : 'Zoom'}</span>
                </span>
                <span className="tabular-nums text-[var(--text-primary)] font-semibold">
                  {zoom.toFixed(2)}×
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleZoomChange(zoom - 0.15)}
                  disabled={!loadedImg || zoom <= MIN_CROP_ZOOM}
                  aria-label={bn ? 'জুম কমান' : 'Zoom out'}
                  className="btn-glass-3d min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[var(--text-primary)] disabled:opacity-40 cursor-pointer"
                >
                  <Minus className="w-4 h-4" aria-hidden="true" />
                </button>
                <input
                  type="range"
                  min={MIN_CROP_ZOOM}
                  max={MAX_CROP_ZOOM}
                  step={0.02}
                  value={zoom}
                  disabled={!loadedImg}
                  onChange={(e) => handleZoomChange(Number(e.target.value))}
                  aria-label={bn ? 'জুম স্লাইডার' : 'Zoom slider'}
                  className="flex-1 accent-[var(--accent)] h-2 cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => handleZoomChange(zoom + 0.15)}
                  disabled={!loadedImg || zoom >= MAX_CROP_ZOOM}
                  aria-label={bn ? 'জুম বাড়ান' : 'Zoom in'}
                  className="btn-glass-3d min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[var(--text-primary)] disabled:opacity-40 cursor-pointer"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              {/* Quick actions */}
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleRotate}
                  disabled={!loadedImg}
                  className="btn-glass-3d flex-1 min-h-[40px] px-3 rounded-xl text-xs font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{bn ? '৯০° ঘোরান' : 'Rotate 90°'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  disabled={!loadedImg}
                  className="btn-glass-3d flex-1 min-h-[40px] px-3 rounded-xl text-xs font-semibold text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{bn ? 'রিসেট' : 'Reset'}</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 px-5 py-4 border-t border-[var(--border-glass)] bg-[#efebe0]/60">
          <button
            type="button"
            onClick={onCancel}
            className="btn-glass-3d min-h-[44px] px-4 rounded-xl text-sm font-semibold text-[var(--text-primary)] cursor-pointer"
          >
            {bn ? 'বাতিল' : 'Cancel'}
          </button>
          <button
            type="button"
            onClick={handleApply}
            disabled={!loadedImg || loading || applying}
            className="btn-glass-primary min-h-[44px] px-5 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            <Check className="w-4 h-4" aria-hidden="true" />
            <span>
              {applying
                ? bn
                  ? 'হচ্ছে...'
                  : 'Applying...'
                : bn
                  ? '১:১ সেট করুন'
                  : 'Apply 1:1 Crop'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
