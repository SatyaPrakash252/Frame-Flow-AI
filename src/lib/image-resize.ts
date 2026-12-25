import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_COVER_ART_BYTES,
  type AllowedImageMimeType,
} from './schemas';

export const MAX_COVER_ART_EDGE = 1024;
const SAFE_TARGET_BYTES = MAX_COVER_ART_BYTES - 16_384;

export interface ResizedCoverArt {
  mimeType: AllowedImageMimeType;
  data: string;
  byteLength: number;
  width: number;
  height: number;
  previewUrl: string;
}

/** Calculates target pixel dimensions bounded by maxEdge while preserving aspect ratio. */
export function computeTargetDimensions(
  width: number,
  height: number,
  maxEdge: number = MAX_COVER_ART_EDGE
): { width: number; height: number } {
  if (width <= 0 || height <= 0) {
    throw new Error('Image dimensions must be positive.');
  }
  const longest = Math.max(width, height);
  if (longest <= maxEdge) {
    return { width: Math.round(width), height: Math.round(height) };
  }
  const scale = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: AllowedImageMimeType,
  quality?: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

async function decodeImageSource(file: File): Promise<{
  source: ImageBitmap | HTMLImageElement;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      cleanup: () => bitmap.close(),
    };
  }

  const objectUrl = URL.createObjectURL(file);
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Could not decode image file.'));
    img.src = objectUrl;
  });
  return {
    source: img,
    width: img.naturalWidth,
    height: img.naturalHeight,
    cleanup: () => URL.revokeObjectURL(objectUrl),
  };
}

/**
 * Resizes a user-selected cover image in the browser to at most 1024px on its longest edge
 * and compresses it below 1 MB before base64 upload.
 */
export async function resizeCoverArtFile(file: File): Promise<ResizedCoverArt> {
  if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.type as AllowedImageMimeType)) {
    throw new Error('Choose a JPEG, PNG, or WebP image file.');
  }

  const decoded = await decodeImageSource(file);
  try {
    let target = computeTargetDimensions(decoded.width, decoded.height, MAX_COVER_ART_EDGE);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser 2D canvas is unavailable to resize cover art.');
    }

    const renderToCanvas = (w: number, h: number) => {
      canvas.width = w;
      canvas.height = h;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(decoded.source, 0, 0, w, h);
    };

    renderToCanvas(target.width, target.height);

    // Try lossless PNG when input is PNG and fits under 1 MB; otherwise step JPEG/WebP quality.
    if (file.type === 'image/png') {
      const pngBlob = await canvasToBlob(canvas, 'image/png');
      if (pngBlob && pngBlob.size > 0 && pngBlob.size < SAFE_TARGET_BYTES) {
        const data = arrayBufferToBase64(await pngBlob.arrayBuffer());
        return {
          mimeType: 'image/png',
          data,
          byteLength: pngBlob.size,
          width: target.width,
          height: target.height,
          previewUrl: URL.createObjectURL(pngBlob),
        };
      }
    }

    const outputMime: AllowedImageMimeType =
      file.type === 'image/webp' ? 'image/webp' : 'image/jpeg';

    const edgeLadder = [1, 0.75, 0.55];
    const qualitySteps = [0.88, 0.78, 0.68, 0.56, 0.45];

    for (const scale of edgeLadder) {
      if (scale < 1) {
        target = computeTargetDimensions(
          decoded.width,
          decoded.height,
          Math.round(MAX_COVER_ART_EDGE * scale)
        );
        renderToCanvas(target.width, target.height);
      }
      for (const quality of qualitySteps) {
        const blob = await canvasToBlob(canvas, outputMime, quality);
        if (blob && blob.size > 0 && blob.size < SAFE_TARGET_BYTES) {
          const data = arrayBufferToBase64(await blob.arrayBuffer());
          return {
            mimeType: outputMime,
            data,
            byteLength: blob.size,
            width: target.width,
            height: target.height,
            previewUrl: URL.createObjectURL(blob),
          };
        }
      }
    }

    throw new Error('Could not compress cover image under 1 MB. Choose a smaller image.');
  } finally {
    decoded.cleanup();
  }
}
