import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_CROP_ZOOM,
  MIN_CROP_ZOOM,
  clampZoom,
  computeSquareCropMetrics,
  getRotatedDimensions,
  normalizeRotationDeg,
} from './imageCrop';

test('normalizes rotation angles to right angles', () => {
  assert.equal(normalizeRotationDeg(0), 0);
  assert.equal(normalizeRotationDeg(90), 90);
  assert.equal(normalizeRotationDeg(180), 180);
  assert.equal(normalizeRotationDeg(270), 270);
  assert.equal(normalizeRotationDeg(360), 0);
  assert.equal(normalizeRotationDeg(-90), 270);
  assert.equal(normalizeRotationDeg(450), 90);
});

test('clamps zoom inside supported range', () => {
  assert.equal(clampZoom(0.2), MIN_CROP_ZOOM);
  assert.equal(clampZoom(1.75), 1.75);
  assert.equal(clampZoom(99), MAX_CROP_ZOOM);
  assert.equal(clampZoom(Number.NaN), MIN_CROP_ZOOM);
});

test('computes cover-fit 1:1 crop metrics for landscape image with zero empty border', () => {
  const m = computeSquareCropMetrics(1600, 800, 400, 1, 999, 999, 0);
  assert.equal(m.baseScale, 0.5);
  assert.equal(m.drawW, 800);
  assert.equal(m.drawH, 400);
  assert.equal(m.maxOffsetX, 200);
  assert.equal(m.maxOffsetY, 0);
  assert.equal(m.clampedX, 200);
  assert.equal(m.clampedY, 0);
});

test('computes cover-fit 1:1 crop metrics for portrait image and negative pan clamping', () => {
  const m = computeSquareCropMetrics(600, 1200, 300, 1, -500, -500, 0);
  assert.equal(m.baseScale, 0.5);
  assert.equal(m.drawW, 300);
  assert.equal(m.drawH, 600);
  assert.equal(m.maxOffsetX, 0);
  assert.equal(m.maxOffsetY, 150);
  assert.equal(m.clampedX, 0);
  assert.equal(m.clampedY, -150);
});

test('swaps rotated dimensions for 90 and 270 degree rotations', () => {
  assert.deepEqual(getRotatedDimensions(1200, 600, 90), {
    width: 600,
    height: 1200,
    rotationDeg: 90,
  });
  const m = computeSquareCropMetrics(1200, 600, 300, 1, 500, 500, 90);
  assert.equal(m.rotatedW, 600);
  assert.equal(m.rotatedH, 1200);
  assert.equal(m.drawW, 300);
  assert.equal(m.drawH, 600);
  assert.equal(m.clampedX, 0);
  assert.equal(m.clampedY, 150);
});

test('expands pan range symmetrically when zooming square image', () => {
  const unzoomed = computeSquareCropMetrics(1000, 1000, 400, 1, 100, -100, 0);
  assert.equal(unzoomed.maxOffsetX, 0);
  assert.equal(unzoomed.maxOffsetY, 0);
  assert.equal(unzoomed.clampedX, 0);
  assert.equal(unzoomed.clampedY, 0);

  const zoomed = computeSquareCropMetrics(1000, 1000, 400, 2, 150, -300, 0);
  assert.equal(zoomed.drawW, 800);
  assert.equal(zoomed.drawH, 800);
  assert.equal(zoomed.maxOffsetX, 200);
  assert.equal(zoomed.maxOffsetY, 200);
  assert.equal(zoomed.clampedX, 150);
  assert.equal(zoomed.clampedY, -200);
});
