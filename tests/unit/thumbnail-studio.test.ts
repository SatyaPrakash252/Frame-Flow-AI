import { describe, expect, it } from 'vitest';
import {
  buildCanvasFont,
  computeCoverCrop,
  exportThumbnailJpgUnder2Mb,
  MAX_THUMBNAIL_EXPORT_BYTES,
  normalizeStudioConfig,
  resolveTextPlacement,
  THUMBNAIL_HEIGHT,
  THUMBNAIL_WIDTH,
  wrapTextToLines,
  type CanvasBlobTarget,
} from '../../src/lib/thumbnail-studio';

describe('thumbnail studio helpers', () => {
  it('computes centered cover crops for wide, tall, square, and 16:9 images', () => {
    expect(computeCoverCrop(1280, 720)).toEqual({ sx: 0, sy: 0, sw: 1280, sh: 720 });

    const square = computeCoverCrop(1000, 1000);
    expect(square.sx).toBe(0);
    expect(square.sw).toBe(1000);
    expect(square.sh).toBeCloseTo(562.5, 2);
    expect(square.sy).toBeCloseTo(218.75, 2);

    const ultrawide = computeCoverCrop(2560, 720);
    expect(ultrawide.sy).toBe(0);
    expect(ultrawide.sh).toBe(720);
    expect(ultrawide.sw).toBeCloseTo(1280, 2);
    expect(ultrawide.sx).toBeCloseTo(640, 2);

    expect(() => computeCoverCrop(0, 720)).toThrow(/positive/i);
  });

  it('wraps overlay lines to fit safe width and resolves 3x3 positions', () => {
    const lines = wrapTextToLines('MIDNIGHT HARBOUR FERRY BALLAD', 220, (text) => text.length * 14);
    expect(lines).toEqual(['MIDNIGHT', 'HARBOUR FERRY', 'BALLAD']);

    const topLeft = resolveTextPlacement('top-left', 72, 2);
    expect(topLeft.textAlign).toBe('left');
    expect(topLeft.x).toBe(Math.round(THUMBNAIL_WIDTH * 0.055));
    expect(topLeft.startY).toBe(Math.round(THUMBNAIL_HEIGHT * 0.085));

    const bottomRight = resolveTextPlacement('bottom-right', 72, 2);
    expect(bottomRight.textAlign).toBe('right');
    expect(bottomRight.x).toBe(THUMBNAIL_WIDTH - Math.round(THUMBNAIL_WIDTH * 0.055));
    expect(bottomRight.startY).toBeLessThan(THUMBNAIL_HEIGHT - Math.round(THUMBNAIL_HEIGHT * 0.085));

    const center = resolveTextPlacement('center', 72, 2);
    expect(center.textAlign).toBe('center');
    expect(center.x).toBe(THUMBNAIL_WIDTH / 2);
  });

  it('normalizes colors, bounds sizes, strips angle brackets, and selects clean Indic font weights', () => {
    const clean = normalizeStudioConfig({
      overlayText: '  <b>RAIN</b>   ON PIER  ',
      position: 'bottom-left',
      fontSize: 999,
      textColor: 'javascript:alert(1)',
      outlineWidth: -5,
      outlineColor: '#F2C200',
    });

    expect(clean.overlayText).toBe('bRAIN/b ON PIER');
    expect(clean.fontSize).toBe(128);
    expect(clean.textColor).toBe('#f4f5f2');
    expect(clean.outlineWidth).toBe(0);
    expect(clean.outlineColor).toBe('#F2C200');

    expect(buildCanvasFont('RAIN ON TAPE', 76)).toContain('700 76px');
    expect(buildCanvasFont('ବର୍ଷା ପରେ ରାତି', 76)).toContain('600 76px');
    expect(buildCanvasFont('आधी रात', 76)).toContain('600 76px');
  });

  it('steps down JPEG quality until exported 1280x720 blob is under 2 MB', async () => {
    const attemptedQualities: number[] = [];
    const fakeCanvas: CanvasBlobTarget = {
      toBlob(cb, _type, quality = 0.92) {
        attemptedQualities.push(quality);
        const bytes = quality > 0.82 ? MAX_THUMBNAIL_EXPORT_BYTES + 250_000 : 850_000;
        cb(new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' }));
      },
    };

    const exported = await exportThumbnailJpgUnder2Mb(fakeCanvas);
    expect(exported.width).toBe(1280);
    expect(exported.height).toBe(720);
    expect(exported.byteLength).toBe(850_000);
    expect(exported.quality).toBe(0.8);
    expect(attemptedQualities).toEqual([0.92, 0.86, 0.8]);
  });

  it('throws cleanly if all JPEG quality levels still exceed 2 MB', async () => {
    const oversizedCanvas: CanvasBlobTarget = {
      toBlob(cb) {
        cb(new Blob([new Uint8Array(MAX_THUMBNAIL_EXPORT_BYTES + 100)], { type: 'image/jpeg' }));
      },
    };

    await expect(exportThumbnailJpgUnder2Mb(oversizedCanvas)).rejects.toThrow(/under 2 MB/i);
  });
});
