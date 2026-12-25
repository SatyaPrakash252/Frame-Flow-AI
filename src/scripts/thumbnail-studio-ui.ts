import {
  DEFAULT_OUTLINE_WIDTH,
  DEFAULT_OVERLAY_FONT_SIZE,
  exportThumbnailJpgUnder2Mb,
  loadStudioImageFile,
  renderThumbnailToCanvas,
  THUMBNAIL_HEIGHT,
  THUMBNAIL_WIDTH,
  type ThumbnailPosition,
  type ThumbnailStudioConfig,
} from '../lib/thumbnail-studio';

interface LoadedStudioImage {
  source: ImageBitmap | HTMLImageElement;
  width: number;
  height: number;
  label: string;
  cleanup: () => void;
}

export interface ThumbnailStudioController {
  syncPackageOverlay: (overlayText: string | null, forceReplace?: boolean) => void;
  setAttachedCoverArtAvailable: (available: boolean, loadCoverArt: () => Promise<File | null>) => void;
}

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing Thumbnail Studio element #${id}`);
  return el as T;
}

/** Wires client-side Canvas thumbnail studio controls, preview canvases, and <2MB JPG download. */
export function initThumbnailStudio(announce: (msg: string) => void): ThumbnailStudioController {
  const mainCanvas = byId<HTMLCanvasElement>('thumb-main-canvas');
  const smallCanvas = byId<HTMLCanvasElement>('thumb-small-canvas');
  const emptyNote = byId<HTMLParagraphElement>('thumb-empty-note');
  const sourceMeta = byId<HTMLSpanElement>('thumb-source-meta');
  const exportStatus = byId<HTMLSpanElement>('thumb-export-status');
  const errorBanner = byId<HTMLParagraphElement>('thumb-error');

  const fileInput = byId<HTMLInputElement>('thumb-file-input');
  const dropzone = byId<HTMLDivElement>('thumb-dropzone');
  const safeGuideInput = byId<HTMLInputElement>('thumb-safe-guide');
  const safeOverlay = byId<HTMLDivElement>('thumb-safe-overlay');
  const invertBtn = byId<HTMLButtonElement>('thumb-invert-btn');
  const useOverlayBtn = byId<HTMLButtonElement>('thumb-use-overlay-btn');
  const useCoverBtn = byId<HTMLButtonElement>('thumb-use-cover-btn');
  const clearImgBtn = byId<HTMLButtonElement>('thumb-clear-img-btn');
  const downloadBtn = byId<HTMLButtonElement>('thumb-download-btn');

  const overlayInput = byId<HTMLInputElement>('thumb-overlay-input');
  const sizeInput = byId<HTMLInputElement>('thumb-size-input');
  const sizeValue = byId<HTMLSpanElement>('thumb-size-value');
  const colorInput = byId<HTMLInputElement>('thumb-color-input');
  const colorValue = byId<HTMLSpanElement>('thumb-color-value');
  const outlineWidthInput = byId<HTMLInputElement>('thumb-outline-width');
  const outlineValue = byId<HTMLSpanElement>('thumb-outline-value');
  const outlineColorInput = byId<HTMLInputElement>('thumb-outline-color');
  const outlineColorValue = byId<HTMLSpanElement>('thumb-outline-color-value');

  let loadedImage: LoadedStudioImage | null = null;
  let latestGeneratedOverlay: string | null = null;
  let overlayTouched = false;
  let isExporting = false;
  let coverArtLoader: (() => Promise<File | null>) | null = null;

  const showThumbError = (message: string | null) => {
    if (message) {
      errorBanner.textContent = message;
      errorBanner.hidden = false;
    } else {
      errorBanner.textContent = '';
      errorBanner.hidden = true;
    }
  };

  const getSelectedPosition = (): ThumbnailPosition => {
    const checked = document.querySelector<HTMLInputElement>('input[name="thumb-position"]:checked');
    return (checked?.value as ThumbnailPosition) || 'bottom-left';
  };

  const readConfig = (): ThumbnailStudioConfig => ({
    overlayText: overlayInput.value,
    position: getSelectedPosition(),
    fontSize: Number(sizeInput.value) || DEFAULT_OVERLAY_FONT_SIZE,
    textColor: colorInput.value,
    outlineWidth: Number(outlineWidthInput.value) ?? DEFAULT_OUTLINE_WIDTH,
    outlineColor: outlineColorInput.value,
  });

  const redraw = () => {
    sizeValue.textContent = `${sizeInput.value} px`;
    colorValue.textContent = colorInput.value.toLowerCase();
    outlineValue.textContent = `${outlineWidthInput.value} px`;
    outlineColorValue.textContent = outlineColorInput.value.toLowerCase();

    const textColorLower = colorInput.value.toLowerCase();
    document.querySelectorAll<HTMLButtonElement>('[data-thumb-text-color]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.thumbTextColor?.toLowerCase() === textColorLower));
    });

    const outlineColorLower = outlineColorInput.value.toLowerCase();
    document.querySelectorAll<HTMLButtonElement>('[data-thumb-outline-color]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.thumbOutlineColor?.toLowerCase() === outlineColorLower));
    });

    const cfg = readConfig();
    renderThumbnailToCanvas(
      mainCanvas,
      loadedImage ? loadedImage.source : null,
      loadedImage ? { width: loadedImage.width, height: loadedImage.height } : null,
      cfg
    );

    const smallCtx = smallCanvas.getContext('2d');
    if (smallCtx) {
      smallCtx.clearRect(0, 0, smallCanvas.width, smallCanvas.height);
      smallCtx.drawImage(mainCanvas, 0, 0, smallCanvas.width, smallCanvas.height);
    }

    const hasImage = loadedImage !== null;
    emptyNote.hidden = hasImage;
    clearImgBtn.hidden = !hasImage;
    downloadBtn.disabled = !hasImage || isExporting;
    useOverlayBtn.disabled = !latestGeneratedOverlay;
  };

  const setLoadedImage = async (file: File, labelPrefix?: string) => {
    showThumbError(null);
    const decoded = await loadStudioImageFile(file);
    if (loadedImage) {
      loadedImage.cleanup();
    }
    loadedImage = {
      source: decoded.source,
      width: decoded.width,
      height: decoded.height,
      label: labelPrefix ? `${labelPrefix} (${decoded.width}×${decoded.height})` : `${file.name} (${decoded.width}×${decoded.height})`,
      cleanup: decoded.cleanup,
    };
    sourceMeta.textContent = loadedImage.label;
    exportStatus.textContent = 'Ready to export 1280×720 JPG under 2 MB.';
    redraw();
    announce(`Loaded thumbnail image: ${decoded.width} by ${decoded.height}.`);
  };

  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    void setLoadedImage(file).catch((err) => {
      showThumbError(err instanceof Error ? err.message : 'Could not load image file.');
    });
  });

  safeGuideInput.addEventListener('change', () => {
    safeOverlay.hidden = !safeGuideInput.checked;
  });

  invertBtn.addEventListener('click', () => {
    const prevText = colorInput.value;
    colorInput.value = outlineColorInput.value;
    outlineColorInput.value = prevText;
    redraw();
    announce('Flipped overlay text and outline colours.');
  });

  dropzone.addEventListener('dragover', (event) => {
    event.preventDefault();
    dropzone.classList.add('is-dragover');
  });

  dropzone.addEventListener('dragleave', () => {
    dropzone.classList.remove('is-dragover');
  });

  dropzone.addEventListener('drop', (event) => {
    event.preventDefault();
    dropzone.classList.remove('is-dragover');
    const file = event.dataTransfer?.files?.[0];
    if (!file) return;
    void setLoadedImage(file).catch((err) => {
      showThumbError(err instanceof Error ? err.message : 'Could not load dropped image file.');
    });
  });

  clearImgBtn.addEventListener('click', () => {
    if (loadedImage) {
      loadedImage.cleanup();
      loadedImage = null;
    }
    fileInput.value = '';
    sourceMeta.textContent = 'No image loaded';
    exportStatus.textContent = 'Upload an image to enable download.';
    showThumbError(null);
    redraw();
    announce('Cleared thumbnail studio image.');
  });

  useCoverBtn.addEventListener('click', () => {
    if (!coverArtLoader) return;
    void coverArtLoader()
      .then((file) => {
        if (!file) {
          showThumbError('No cover art image is attached in Ground it.');
          return;
        }
        return setLoadedImage(file, 'Attached cover art');
      })
      .catch((err) => {
        showThumbError(err instanceof Error ? err.message : 'Could not load attached cover art.');
      });
  });

  useOverlayBtn.addEventListener('click', () => {
    if (!latestGeneratedOverlay) return;
    overlayInput.value = latestGeneratedOverlay;
    overlayTouched = false;
    redraw();
    announce(`Loaded generated overlay: ${latestGeneratedOverlay}`);
  });

  overlayInput.addEventListener('input', () => {
    overlayTouched = overlayInput.value.trim().length > 0;
    redraw();
  });

  document.querySelectorAll<HTMLInputElement>('input[name="thumb-position"]').forEach((radio) => {
    radio.addEventListener('change', redraw);
  });

  sizeInput.addEventListener('input', redraw);
  colorInput.addEventListener('input', redraw);
  outlineWidthInput.addEventListener('input', redraw);
  outlineColorInput.addEventListener('input', redraw);

  document.querySelectorAll<HTMLButtonElement>('[data-thumb-text-color]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const color = btn.dataset.thumbTextColor;
      if (color) {
        colorInput.value = color;
        redraw();
      }
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-thumb-outline-color]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const color = btn.dataset.thumbOutlineColor;
      if (color) {
        outlineColorInput.value = color;
        redraw();
      }
    });
  });

  downloadBtn.addEventListener('click', () => {
    if (!loadedImage || isExporting) return;
    isExporting = true;
    showThumbError(null);
    exportStatus.textContent = `Encoding ${THUMBNAIL_WIDTH}×${THUMBNAIL_HEIGHT} JPG...`;
    redraw();

    void exportThumbnailJpgUnder2Mb(mainCanvas)
      .then((exported) => {
        const slug = (overlayInput.value.trim() || 'frameflow')
          .toLowerCase()
          .replace(/[^\p{L}\p{N}]+/gu, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 40) || 'frameflow';
        const filename = `${slug}-thumbnail-1280x720.jpg`;
        const url = URL.createObjectURL(exported.blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);

        const kb = Math.max(1, Math.round(exported.byteLength / 1024));
        exportStatus.textContent = `Exported ${filename} · ${exported.width}×${exported.height} · ${kb} KB (q=${exported.quality})`;
        announce(`Downloaded ${filename} (${kb} KB).`);
      })
      .catch((err) => {
        const message = err instanceof Error ? err.message : 'Failed to export JPEG thumbnail.';
        showThumbError(message);
        exportStatus.textContent = 'Export failed. Check error above.';
      })
      .finally(() => {
        isExporting = false;
        redraw();
      });
  });

  if (typeof document !== 'undefined' && 'fonts' in document) {
    void document.fonts.ready.then(() => {
      redraw();
    });
  }

  redraw();

  return {
    syncPackageOverlay(overlayText: string | null, forceReplace = false) {
      latestGeneratedOverlay = overlayText;
      if (overlayText && (forceReplace || !overlayTouched || !overlayInput.value.trim())) {
        overlayInput.value = overlayText;
        overlayTouched = false;
      }
      redraw();
    },
    setAttachedCoverArtAvailable(available: boolean, loader: () => Promise<File | null>) {
      coverArtLoader = available ? loader : null;
      useCoverBtn.hidden = !available;
    },
  };
}
