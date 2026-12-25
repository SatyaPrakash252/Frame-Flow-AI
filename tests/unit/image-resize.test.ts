import { describe, expect, it } from 'vitest';
import { computeTargetDimensions } from '../../src/lib/image-resize';

describe('computeTargetDimensions', () => {
  it('keeps images already within 1024px unchanged', () => {
    expect(computeTargetDimensions(800, 600)).toEqual({ width: 800, height: 600 });
    expect(computeTargetDimensions(1024, 576)).toEqual({ width: 1024, height: 576 });
  });

  it('scales down landscape and portrait images proportionally to max 1024px', () => {
    expect(computeTargetDimensions(2048, 1024)).toEqual({ width: 1024, height: 512 });
    expect(computeTargetDimensions(1500, 3000)).toEqual({ width: 512, height: 1024 });
  });

  it('rejects non-positive dimensions', () => {
    expect(() => computeTargetDimensions(0, 500)).toThrow();
  });
});
