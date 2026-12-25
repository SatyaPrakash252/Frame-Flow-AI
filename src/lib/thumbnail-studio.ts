import { ALLOWED_IMAGE_MIME_TYPES, type AllowedImageMimeType } from './schemas';

export const THUMBNAIL_WIDTH = 1280;
export const THUMBNAIL_HEIGHT = 720;
export const MAX_THUMBNAIL_EXPORT_BYTES = 2_000_000;
export const MIN_OVERLAY_FONT_SIZE = 36;
export const MAX_OVERLAY_FONT_SIZE = 128;
export const DEFAULT_OVERLAY_FONT_SIZE = 76;
export const MAX_OUTLINE_WIDTH = 18;
export const DEFAULT_OUTLINE_WIDTH = 8;

export const THUMBNAIL_POSITIONS = [
  'top-left',
  'top-center',
  'top-right',
  'middle-left',
  'center',
  'middle-right',
  'bottom-left',
  'bottom-center',
  'bottom-right',
] as const;

export type ThumbnailPosition = (typeof THUMBNAIL_POSITIONS)[number];

export interface ThumbnailStudioConfig {
  overlayText: string;
  position: ThumbnailPosition;
  fontSize: number;
  textColor: string;
  outlineWidth: number;
  outlineColor: string;
}

export interface CoverCropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export interface TextPlacement {
  x: number;
  startY: number;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  lineHeight: number;
  maxWidth: number;
}

export interface ExportedThumbnail {
  blob: Blob;
  byteLength: number;
  quality: number;
  width: number;
  height: number;
  previewUrl: string;
}

export interface CanvasBlobTarget {
  toBlob(callback: (blob: Blob | null) => void, type?: string, quality?: number): void;
}

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;
const INDIC_SCRIPT_RE = /[\p{Script=Devanagari}\p{Script=Oriya}]/u;

/** Clamps and normalizes user-selected studio typography settings into safe rendering bounds. */
export function normalizeStudioConfig(config: ThumbnailStudioConfig): ThumbnailStudioConfig {
  const fontSize = Math.round(
    Math.min(MAX_OVERLAY_FONT_SIZE, Math.max(MIN_OVERLAY_FONT_SIZE, config.fontSize || DEFAULT_OVERLAY_FONT_SIZE))
  );
  const outlineWidth = Math.round(
    Math.min(MAX_OUTLINE_WIDTH, Math.max(0, Number.isFinite(config.outlineWidth) ? config.outlineWidth : DEFAULT_OUTLINE_WIDTH))
  );
  const position = THUMBNAIL_POSITIONS.includes(config.position) ? config.position : 'bottom-left';
  const textColor = HEX_COLOR_RE.test(config.textColor) ? config.textColor : '#f4f5f2';
  const outlineColor = HEX_COLOR_RE.test(config.outlineColor) ? config.outlineColor : '#17191c';

  return {
    overlayText: config.overlayText.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim(),
    position,
    fontSize,
    textColor,
    outlineWidth,
    outlineColor,
  };
}

/**
 * Computes a centered object-cover source crop rectangle so an uploaded image of any
 * aspect ratio fills the 1280x720 thumbnail canvas without stretching or letterboxing.
 */
export function computeCoverCrop(
  srcWidth: number,
  srcHeight: number,
  dstWidth: number = THUMBNAIL_WIDTH,
  dstHeight: number = THUMBNAIL_HEIGHT
): CoverCropRect {
  if (srcWidth <= 0 || srcHeight <= 0 || dstWidth <= 0 || dstHeight <= 0) {
    throw new Error('Image and canvas dimensions must be positive.');
  }
  const srcAspect = srcWidth / srcHeight;
  const dstAspect = dstWidth / dstHeight;

  if (Math.abs(srcAspect - dstAspect) < 0.0001) {
    return { sx: 0, sy: 0, sw: srcWidth, sh: srcHeight };
  }

  if (srcAspect > dstAspect) {
    const sw = srcHeight * dstAspect;
    return {
      sx: (srcWidth - sw) / 2,
      sy: 0,
      sw,
      sh: srcHeight,
    };
  }

  const sh = srcWidth / dstAspect;
  return {
    sx: 0,
    sy: (srcHeight - sh) / 2,
    sw: srcWidth,
    sh,
  };
}

/** Wraps overlay text into lines that fit within maxWidth using a measurable 2D text context. */
export function wrapTextToLines(
  text: string,
  maxWidth: number,
  measureWidth: (candidate: string) => number
): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];

  const words = cleaned.split(' ');
  const lines: string[] = [];
  let currentLine = '';

  for (const word of words) {
    const candidate = currentLine ? `${currentLine} ${word}` : word;
    if (!currentLine || measureWidth(candidate) <= maxWidth) {
      currentLine = candidate;
    } else {
      lines.push(currentLine);
      currentLine = word;
    }
  }
  if (currentLine) {
    lines.push(currentLine);
  }
  return lines;
}

/** Maps a 3x3 framing position and line count to safe-area coordinates on 1280x720. */
export function resolveTextPlacement(
  position: ThumbnailPosition,
  fontSize: number,
  lineCount: number,
  width: number = THUMBNAIL_WIDTH,
  height: number = THUMBNAIL_HEIGHT
): TextPlacement {
  const padX = Math.round(width * 0.055);
  const padY = Math.round(height * 0.085);
  const maxWidth = width - padX * 2;
  const lineHeight = Math.round(fontSize * 1.16);
  const totalBlockHeight = Math.max(1, lineCount) * lineHeight;

  const isLeft = position.endsWith('left');
  const isRight = position.endsWith('right');
  const textAlign: CanvasTextAlign = isLeft ? 'left' : isRight ? 'right' : 'center';
  const x = isLeft ? padX : isRight ? width - padX : width / 2;

  let startY: number;
  if (position.startsWith('top')) {
    startY = padY;
  } else if (position.startsWith('bottom')) {
    startY = height - padY - totalBlockHeight;
  } else {
    startY = Math.round((height - totalBlockHeight) / 2);
  }

  return {
    x,
    startY: Math.max(padY / 2, startY),
    textAlign,
    textBaseline: 'top',
    lineHeight,
    maxWidth,
  };
}

/** Builds a Canvas font declaration that preserves crisp weights across Latin, Hindi, and Odia. */
export function buildCanvasFont(text: string, fontSize: number): string {
  const weight = INDIC_SCRIPT_RE.test(text) ? 600 : 700;
  return `${weight} ${fontSize}px 'Anybody Variable', 'Noto Sans Devanagari', 'Noto Sans Oriya', system-ui, sans-serif`;
}

/** Decodes an uploaded JPEG/PNG/WebP file for Canvas drawing. */
export async function loadStudioImageFile(file: File): Promise<{
  source: ImageBitmap | HTMLImageElement;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.type as AllowedImageMimeType)) {
    throw new Error('Choose a JPEG, PNG, or WebP image file.');
  }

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
    img.onerror = () => reject(new Error('Could not decode selected image.'));
    img.src = objectUrl;
  });
  return {
    source: img,
    width: img.naturalWidth,
    height: img.naturalHeight,
    cleanup: () => URL.revokeObjectURL(objectUrl),
  };
}

/** Renders the uploaded still (or neutral cutting-room frame) and text overlay at 1280x720. */
export function renderThumbnailToCanvas(
  canvas: HTMLCanvasElement,
  imageSource: CanvasImageSource | null,
  imageSize: { width: number; height: number } | null,
  rawConfig: ThumbnailStudioConfig
): void {
  const config = normalizeStudioConfig(rawConfig);
  canvas.width = THUMBNAIL_WIDTH;
  canvas.height = THUMBNAIL_HEIGHT;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser 2D canvas is unavailable.');
  }

  ctx.clearRect(0, 0, THUMBNAIL_WIDTH, THUMBNAIL_HEIGHT);

  if (imageSource && imageSize && imageSize.width > 0 && imageSize.height > 0) {
    const crop = computeCoverCrop(
      imageSize.width,
      imageSize.height,
      THUMBNAIL_WIDTH,
      THUMBNAIL_HEIGHT
    );
    ctx.drawImage(
      imageSource,
      crop.sx,
      crop.sy,
      crop.sw,
      crop.sh,
      0,
      0,
      THUMBNAIL_WIDTH,
      THUMBNAIL_HEIGHT
    );
  } else {
    ctx.fillStyle = '#17191c';
    ctx.fillRect(0, 0, THUMBNAIL_WIDTH, THUMBNAIL_HEIGHT);
  }

  if (!config.overlayText) {
    return;
  }

  ctx.font = buildCanvasFont(config.overlayText, config.fontSize);
  const padX = Math.round(THUMBNAIL_WIDTH * 0.055);
  const lines = wrapTextToLines(
    config.overlayText,
    THUMBNAIL_WIDTH - padX * 2,
    (candidate) => ctx.measureText(candidate).width
  );

  const placement = resolveTextPlacement(
    config.position,
    config.fontSize,
    lines.length,
    THUMBNAIL_WIDTH,
    THUMBNAIL_HEIGHT
  );

  ctx.textAlign = placement.textAlign;
  ctx.textBaseline = placement.textBaseline;
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  lines.forEach((line, index) => {
    const y = placement.startY + index * placement.lineHeight;
    if (config.outlineWidth > 0) {
      ctx.strokeStyle = config.outlineColor;
      ctx.lineWidth = config.outlineWidth * 2;
      ctx.strokeText(line, placement.x, y, placement.maxWidth);
    }
    ctx.fillStyle = config.textColor;
    ctx.fillText(line, placement.x, y, placement.maxWidth);
  });
}

function encodeJpegBlob(canvas: CanvasBlobTarget, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality);
  });
}

/**
 * Encodes a rendered 1280x720 canvas to JPEG, stepping down quality if needed until
 * the resulting file is strictly below 2 MB (2,000,000 bytes).
 */
export async function exportThumbnailJpgUnder2Mb(
  canvas: CanvasBlobTarget,
  maxBytes: number = MAX_THUMBNAIL_EXPORT_BYTES
): Promise<Omit<ExportedThumbnail, 'previewUrl'>> {
  const qualitySteps = [0.92, 0.86, 0.8, 0.72, 0.64, 0.54, 0.44];

  for (const quality of qualitySteps) {
    const blob = await encodeJpegBlob(canvas, quality);
    if (blob && blob.size > 0 && blob.size <= maxBytes) {
      return {
        blob,
        byteLength: blob.size,
        quality,
        width: THUMBNAIL_WIDTH,
        height: THUMBNAIL_HEIGHT,
      };
    }
  }

  throw new Error('Could not export 1280x720 JPG under 2 MB. Try a less noisy image.');
}
