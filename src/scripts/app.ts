import '../lib/zod-config';
import { loadStudioFooter, saveStudioFooter } from '../lib/footer-store';
import {
  buildExportFilename,
  buildStudioFooterBlock,
  composeFullDescription,
  countTotalYouTubeHashtags,
  countUtf8Bytes,
  formatHashtagsBlock,
  formatPackageAsMarkdown,
  formatPackageAsTxt,
  formatPackageForCopy,
  formatTagsBlock,
  MAX_DESCRIPTION_BYTES,
  MAX_TOTAL_HASHTAGS,
  type StudioFooterConfig,
} from '../lib/formatters';
import {
  clearHistory,
  deleteHistoryEntry,
  exportHistoryJson,
  importHistoryJson,
  loadHistory,
  saveHistoryEntry,
  searchHistory,
  updateHistoryChosenTitle,
  type HistoryEntry,
} from '../lib/history';
import { resizeCoverArtFile, type ResizedCoverArt } from '../lib/image-resize';
import {
  calculateWeightedTagsLength,
  countWords,
  LANGUAGES,
  MAX_GROUNDING_LENGTH,
  MAX_TOPIC_LENGTH,
  RELEASE_TYPES,
  TONES,
  type GenerateRequest,
  type GenerateResponse,
  type Language,
  type PackageContent,
  type ReleaseType,
  type SectionKey,
  type Tone,
} from '../lib/schemas';
import { checkTitle } from '../lib/title-check';

import {
  applyThemePreference,
  readThemePreference,
} from '../lib/theme';
import { initMarketPanel } from './market-ui';
import { initThumbnailStudio } from './thumbnail-studio-ui';

const SVG_NS = 'http://www.w3.org/2000/svg';

type TargetColumn = 'primary' | 'secondary';

interface UndoSnapshot {
  result: GenerateResponse;
  chosenPrimaryIndex: number;
  chosenSecondaryIndex: number;
  historyId: string | null;
}

interface ColumnRefs {
  root: HTMLDivElement;
  target: TargetColumn;
  banner: HTMLDivElement;
  langLabel: HTMLSpanElement;
  copyColBtn: HTMLButtonElement;
  titlesMeta: HTMLSpanElement;
  titlesWarning: HTMLParagraphElement;
  takesList: HTMLUListElement;
  copyChosenTitleBtn: HTMLButtonElement;
  descriptionMeta: HTMLSpanElement;
  descriptionBytesMeta: HTMLSpanElement;
  descriptionWarning: HTMLParagraphElement;
  descriptionBody: HTMLParagraphElement;
  descriptionFooterPreview: HTMLParagraphElement;
  copyDescriptionBtn: HTMLButtonElement;
  hashtagsMeta: HTMLSpanElement;
  hashtagsLimitMeta: HTMLSpanElement;
  hashtagsWarning: HTMLParagraphElement;
  hashtagsList: HTMLDivElement;
  copyHashtagsBtn: HTMLButtonElement;
  tagsMeta: HTMLSpanElement;
  tagsWarning: HTMLParagraphElement;
  tagsList: HTMLDivElement;
  tagsLine: HTMLParagraphElement;
  copyTagsBtn: HTMLButtonElement;
  thumbnailMeta: HTMLSpanElement;
  thumbnailWarning: HTMLParagraphElement;
  thumbnailOverlay: HTMLParagraphElement;
  thumbnailConcept: HTMLParagraphElement;
  copyOverlayBtn: HTMLButtonElement;
  copyConceptBtn: HTMLButtonElement;
  previewDesktopBtn: HTMLButtonElement;
  previewMobileBtn: HTMLButtonElement;
  previewBox: HTMLDivElement;
  previewThumbOverlay: HTMLSpanElement;
  previewTitle: HTMLParagraphElement;
  previewSnippet: HTMLParagraphElement;
  previewTruncationNote: HTMLParagraphElement;
}

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing required element #${id}`);
  }
  return el as T;
}

function qIn<T extends HTMLElement>(root: HTMLElement, id: string): T {
  const el = root.querySelector(`#${id}`);
  if (!el) {
    throw new Error(`Missing cloned element #${id}`);
  }
  return el as T;
}

// Slate elements
const form = byId<HTMLFormElement>('slate-form');
const topicInput = byId<HTMLTextAreaElement>('topic');
const topicCounter = byId<HTMLSpanElement>('topic-counter');
const topicError = byId<HTMLParagraphElement>('topic-error');
const languageSelect = byId<HTMLSelectElement>('language');
const toneSelect = byId<HTMLSelectElement>('tone');
const secondLanguageSelect = byId<HTMLSelectElement>('second-language');
const groundingSummaryMeta = byId<HTMLSpanElement>('grounding-summary-meta');
const groundingTextInput = byId<HTMLTextAreaElement>('grounding-text');
const groundingCounter = byId<HTMLSpanElement>('grounding-counter');
const groundingError = byId<HTMLParagraphElement>('grounding-error');
const coverArtInput = byId<HTMLInputElement>('cover-art-input');
const coverArtError = byId<HTMLParagraphElement>('cover-art-error');
const coverArtPreviewWrap = byId<HTMLDivElement>('cover-art-preview-wrap');
const coverArtPreview = byId<HTMLImageElement>('cover-art-preview');
const coverArtMeta = byId<HTMLSpanElement>('cover-art-meta');
const coverArtClearBtn = byId<HTMLButtonElement>('cover-art-clear-btn');

const footerEnabledInput = byId<HTMLInputElement>('footer-enabled');
const footerCreditsInput = byId<HTMLTextAreaElement>('footer-credits');
const footerLinksInput = byId<HTMLTextAreaElement>('footer-links');
const footerSummaryMeta = byId<HTMLSpanElement>('footer-summary-meta');
const footerBytesMeta = byId<HTMLSpanElement>('footer-bytes-meta');
const footerHashtagsMeta = byId<HTMLSpanElement>('footer-hashtags-meta');

const studioKeyGroup = byId<HTMLDivElement>('studio-key-group');
const studioKeyInput = byId<HTMLInputElement>('studio-key');
const generateBtn = byId<HTMLButtonElement>('generate-btn');

// Topbar & History Drawer
const themeToggleBtn = byId<HTMLButtonElement>('theme-toggle-btn');
const historyToggleBtn = byId<HTMLButtonElement>('history-toggle-btn');
const historyBackdrop = byId<HTMLDivElement>('history-backdrop');
const historyDrawer = byId<HTMLElement>('history-drawer');
const historyCloseBtn = byId<HTMLButtonElement>('history-close-btn');
const historySearchInput = byId<HTMLInputElement>('history-search');
const historyExportBtn = byId<HTMLButtonElement>('history-export-btn');
const historyImportInput = byId<HTMLInputElement>('history-import-input');
const historyClearBtn = byId<HTMLButtonElement>('history-clear-btn');
const historyClearCancelBtn = byId<HTMLButtonElement>('history-clear-cancel-btn');
const historyImportError = byId<HTMLParagraphElement>('history-import-error');
const historyNotice = byId<HTMLParagraphElement>('history-notice');
const historyEmpty = byId<HTMLParagraphElement>('history-empty');
const historyList = byId<HTMLUListElement>('history-list');

// Contact Sheet header & states
const liveStatus = byId<HTMLDivElement>('live-status');
const resultModel = byId<HTMLSpanElement>('result-model');
const undoBtn = byId<HTMLButtonElement>('undo-btn');
const exportTxtBtn = byId<HTMLButtonElement>('export-txt-btn');
const exportMdBtn = byId<HTMLButtonElement>('export-md-btn');
const copyAllBtn = byId<HTMLButtonElement>('copy-all-btn');
const refineBarWrap = byId<HTMLDivElement>('refine-bar-wrap');
const refineForm = byId<HTMLFormElement>('refine-form');
const refineInput = byId<HTMLInputElement>('refine-input');
const refineTargetSelect = byId<HTMLSelectElement>('refine-target');
const refineSubmitBtn = byId<HTMLButtonElement>('refine-submit-btn');

const sheetError = byId<HTMLDivElement>('sheet-error');
const errorCodeEl = byId<HTMLSpanElement>('error-code');
const errorMessageEl = byId<HTMLParagraphElement>('error-message');
const sheetLoading = byId<HTMLDivElement>('sheet-loading');
const loadingMessageEl = byId<HTMLParagraphElement>('loading-message');
const sheetEmpty = byId<HTMLDivElement>('sheet-empty');
const sheetResults = byId<HTMLDivElement>('sheet-results');
const sheetColumns = byId<HTMLDivElement>('sheet-columns');
const primaryColumnRoot = byId<HTMLDivElement>('column-primary');
const secondaryColumnRoot = byId<HTMLDivElement>('column-secondary');

// Prepare Secondary column by cloning Primary template cleanly with unique IDs
function initSecondaryColumnTemplate(): void {
  const clone = primaryColumnRoot.cloneNode(true) as HTMLDivElement;
  clone.id = 'column-secondary-inner';
  clone.querySelectorAll<HTMLElement>('[id]').forEach((el) => {
    el.id = `sec-${el.id}`;
  });
  clone.querySelectorAll<HTMLElement>('[aria-labelledby]').forEach((el) => {
    const val = el.getAttribute('aria-labelledby');
    if (val) el.setAttribute('aria-labelledby', `sec-${val}`);
  });
  clone.querySelectorAll<HTMLElement>('[data-target]').forEach((el) => {
    el.setAttribute('data-target', 'secondary');
  });
  secondaryColumnRoot.replaceChildren(...Array.from(clone.childNodes));
}

initSecondaryColumnTemplate();

function bindColumnRefs(root: HTMLDivElement, target: TargetColumn, prefix: string): ColumnRefs {
  return {
    root,
    target,
    banner: qIn<HTMLDivElement>(root, `${prefix}primary-col-header`),
    langLabel: qIn<HTMLSpanElement>(root, `${prefix}primary-col-lang`),
    copyColBtn: qIn<HTMLButtonElement>(root, `${prefix}primary-col-copy-btn`),
    titlesMeta: qIn<HTMLSpanElement>(root, `${prefix}titles-meta`),
    titlesWarning: qIn<HTMLParagraphElement>(root, `${prefix}titles-warning`),
    takesList: qIn<HTMLUListElement>(root, `${prefix}takes-list`),
    copyChosenTitleBtn: qIn<HTMLButtonElement>(root, `${prefix}copy-chosen-title-btn`),
    descriptionMeta: qIn<HTMLSpanElement>(root, `${prefix}description-meta`),
    descriptionBytesMeta: qIn<HTMLSpanElement>(root, `${prefix}description-bytes-meta`),
    descriptionWarning: qIn<HTMLParagraphElement>(root, `${prefix}description-warning`),
    descriptionBody: qIn<HTMLParagraphElement>(root, `${prefix}description-body`),
    descriptionFooterPreview: qIn<HTMLParagraphElement>(root, `${prefix}description-footer-preview`),
    copyDescriptionBtn: qIn<HTMLButtonElement>(root, `${prefix}copy-description-btn`),
    hashtagsMeta: qIn<HTMLSpanElement>(root, `${prefix}hashtags-meta`),
    hashtagsLimitMeta: qIn<HTMLSpanElement>(root, `${prefix}hashtags-limit-meta`),
    hashtagsWarning: qIn<HTMLParagraphElement>(root, `${prefix}hashtags-warning`),
    hashtagsList: qIn<HTMLDivElement>(root, `${prefix}hashtags-list`),
    copyHashtagsBtn: qIn<HTMLButtonElement>(root, `${prefix}copy-hashtags-btn`),
    tagsMeta: qIn<HTMLSpanElement>(root, `${prefix}tags-meta`),
    tagsWarning: qIn<HTMLParagraphElement>(root, `${prefix}tags-warning`),
    tagsList: qIn<HTMLDivElement>(root, `${prefix}tags-list`),
    tagsLine: qIn<HTMLParagraphElement>(root, `${prefix}tags-line`),
    copyTagsBtn: qIn<HTMLButtonElement>(root, `${prefix}copy-tags-btn`),
    thumbnailMeta: qIn<HTMLSpanElement>(root, `${prefix}thumbnail-meta`),
    thumbnailWarning: qIn<HTMLParagraphElement>(root, `${prefix}thumbnail-warning`),
    thumbnailOverlay: qIn<HTMLParagraphElement>(root, `${prefix}thumbnail-overlay`),
    thumbnailConcept: qIn<HTMLParagraphElement>(root, `${prefix}thumbnail-concept`),
    copyOverlayBtn: qIn<HTMLButtonElement>(root, `${prefix}copy-overlay-btn`),
    copyConceptBtn: qIn<HTMLButtonElement>(root, `${prefix}copy-concept-btn`),
    previewDesktopBtn: qIn<HTMLButtonElement>(root, `${prefix}preview-desktop-btn`),
    previewMobileBtn: qIn<HTMLButtonElement>(root, `${prefix}preview-mobile-btn`),
    previewBox: qIn<HTMLDivElement>(root, `${prefix}search-preview-box`),
    previewThumbOverlay: qIn<HTMLSpanElement>(root, `${prefix}preview-thumb-overlay`),
    previewTitle: qIn<HTMLParagraphElement>(root, `${prefix}preview-title`),
    previewSnippet: qIn<HTMLParagraphElement>(root, `${prefix}preview-snippet`),
    previewTruncationNote: qIn<HTMLParagraphElement>(root, `${prefix}preview-truncation-note`),
  };
}

const primaryRefs = bindColumnRefs(primaryColumnRoot, 'primary', '');
const secondaryRefs = bindColumnRefs(secondaryColumnRoot, 'secondary', 'sec-');
const thumbnailStudio = initThumbnailStudio(announce);
const marketPanel = initMarketPanel({
  getStudioKey: () => studioKeyInput.value.trim(),
  onUnauthorized: () => {
    studioKeyGroup.hidden = false;
    studioKeyInput.focus();
  },
  announce,
});

// Application state
let activeResult: GenerateResponse | null = null;
let activeHistoryId: string | null = null;
let chosenPrimaryIndex = 0;
let chosenSecondaryIndex = 0;
let currentLanguage: Language = 'English';
let coverArtState: ResizedCoverArt | null = null;
let footerConfig: StudioFooterConfig = loadStudioFooter().config;
let undoStack: UndoSnapshot[] = [];
let clearConfirmPending = false;
let isGenerating = false;

function announce(message: string): void {
  liveStatus.textContent = message;
}

function getSelectedType(): ReleaseType {
  const checked = form.querySelector<HTMLInputElement>('input[name="type"]:checked');
  const val = checked?.value;
  return RELEASE_TYPES.includes(val as ReleaseType) ? (val as ReleaseType) : 'Song';
}

function setSelectedType(type: ReleaseType): void {
  const radios = form.querySelectorAll<HTMLInputElement>('input[name="type"]');
  for (const radio of radios) {
    radio.checked = radio.value === type;
  }
}

function syncSecondLanguageOptions(): void {
  const primaryLang = languageSelect.value;
  for (const option of Array.from(secondLanguageSelect.options)) {
    if (!option.value) continue;
    option.disabled = option.value === primaryLang;
  }
  if (secondLanguageSelect.value === primaryLang) {
    secondLanguageSelect.value = '';
  }
}

function updateGroundingSummary(): void {
  const hasText = groundingTextInput.value.trim().length > 0;
  const hasImage = coverArtState !== null;
  if (hasText && hasImage) {
    groundingSummaryMeta.textContent = 'Text + cover art attached';
  } else if (hasText) {
    groundingSummaryMeta.textContent = `${groundingTextInput.value.trim().length} chars`;
  } else if (hasImage && coverArtState) {
    groundingSummaryMeta.textContent = `${coverArtState.width}x${coverArtState.height} image`;
  } else {
    groundingSummaryMeta.textContent = 'Optional';
  }
}

function updateTopicCounter(): void {
  const length = topicInput.value.trim().length;
  topicCounter.textContent = `${length} / ${MAX_TOPIC_LENGTH}`;
  const isOver = length > MAX_TOPIC_LENGTH;
  topicCounter.classList.toggle('is-over', isOver);
  if (length > 0 && !isOver) {
    topicInput.removeAttribute('aria-invalid');
    topicError.hidden = true;
    topicError.textContent = '';
  }
}

function updateGroundingCounter(): void {
  const length = groundingTextInput.value.trim().length;
  groundingCounter.textContent = `${length} / ${MAX_GROUNDING_LENGTH}`;
  const isOver = length > MAX_GROUNDING_LENGTH;
  groundingCounter.classList.toggle('is-over', isOver);
  if (!isOver) {
    groundingTextInput.removeAttribute('aria-invalid');
    groundingError.hidden = true;
    groundingError.textContent = '';
  }
  updateGroundingSummary();
}

function clearCoverArt(): void {
  if (coverArtState) {
    URL.revokeObjectURL(coverArtState.previewUrl);
  }
  coverArtState = null;
  coverArtInput.value = '';
  coverArtPreview.removeAttribute('src');
  coverArtPreviewWrap.hidden = true;
  coverArtError.hidden = true;
  coverArtError.textContent = '';
  thumbnailStudio.setAttachedCoverArtAvailable(false, async () => null);
  updateGroundingSummary();
}

function updateFooterCounters(): void {
  const activePkg = activeResult?.primary;
  const fullDesc = composeFullDescription(activePkg?.description ?? '', footerConfig);
  const bytes = countUtf8Bytes(fullDesc);
  const totalHashtags = countTotalYouTubeHashtags(activePkg?.hashtags ?? [], fullDesc);

  footerBytesMeta.textContent = `${bytes} / ${MAX_DESCRIPTION_BYTES} bytes`;
  footerBytesMeta.classList.toggle('is-over', bytes > MAX_DESCRIPTION_BYTES);

  footerHashtagsMeta.textContent = `${totalHashtags} / ${MAX_TOTAL_HASHTAGS} hashtags`;
  footerHashtagsMeta.classList.toggle('is-over', totalHashtags > MAX_TOTAL_HASHTAGS);

  const footerBlock = buildStudioFooterBlock(footerConfig);
  footerSummaryMeta.textContent =
    footerConfig.enabled && footerBlock ? 'Active' : footerBlock ? 'Paused' : 'Saved locally';
}

async function copyText(button: HTMLButtonElement, text: string, label: string): Promise<void> {
  const original = button.textContent ?? 'Copy';
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
    } else {
      throw new Error('Clipboard API unavailable');
    }
    button.textContent = 'Copied';
    announce(`${label} copied.`);
  } catch {
    button.textContent = 'Copy failed';
    announce(`Could not copy ${label.toLowerCase()}. Select the text manually.`);
  }
  window.setTimeout(() => {
    button.textContent = original;
  }, 1500);
}

function triggerDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function createPencilSvg(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'pencil-ring');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('viewBox', '0 0 360 100');
  svg.setAttribute('preserveAspectRatio', 'none');

  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('class', 'pencil-path');
  path.setAttribute('vector-effect', 'non-scaling-stroke');
  path.setAttribute(
    'd',
    'M16,7 C86,2 276,2 346,7 C357,14 357,86 346,93 C276,98 86,98 14,93 C3,86 3,14 18,7 C28,4 42,3 56,4'
  );
  svg.appendChild(path);
  return svg;
}

function getTargetPackage(target: TargetColumn): PackageContent | undefined {
  if (!activeResult) return undefined;
  return target === 'secondary' ? activeResult.secondary?.package : activeResult.primary;
}

function getChosenIndex(target: TargetColumn): number {
  return target === 'secondary' ? chosenSecondaryIndex : chosenPrimaryIndex;
}

function updatePreviewForColumn(refs: ColumnRefs, pkg: PackageContent, chosenIdx: number): void {
  const chosenTitle = pkg.titles[chosenIdx]?.text ?? pkg.titles[0]?.text ?? '';
  const isMobile = refs.previewBox.classList.contains('is-mobile');
  const approxCut = isMobile ? 55 : 70;
  const fullDesc = composeFullDescription(pkg.description, footerConfig);
  const snippet = fullDesc.length > 125 ? `${fullDesc.slice(0, 122).trimEnd()}...` : fullDesc;

  refs.previewThumbOverlay.textContent = pkg.thumbnail.overlayText;
  refs.previewTitle.textContent =
    chosenTitle.length > approxCut ? `${chosenTitle.slice(0, approxCut - 1).trimEnd()}...` : chosenTitle;
  refs.previewSnippet.textContent = snippet;

  if (chosenTitle.length > approxCut) {
    refs.previewTruncationNote.textContent = `Title (${chosenTitle.length} chars) may truncate around ${approxCut} chars in ${isMobile ? 'mobile' : 'desktop'} search.`;
    refs.previewTruncationNote.hidden = false;
  } else {
    refs.previewTruncationNote.textContent = '';
    refs.previewTruncationNote.hidden = true;
  }
}

function selectTitleIndex(target: TargetColumn, index: number): void {
  const pkg = getTargetPackage(target);
  if (!pkg) return;

  const maxIndex = pkg.titles.length - 1;
  const clamped = Math.max(0, Math.min(index, maxIndex));
  if (target === 'secondary') {
    chosenSecondaryIndex = clamped;
  } else {
    chosenPrimaryIndex = clamped;
  }

  const refs = target === 'secondary' ? secondaryRefs : primaryRefs;
  const buttons = refs.takesList.querySelectorAll<HTMLButtonElement>('.take-select');
  buttons.forEach((btn, idx) => {
    btn.setAttribute('aria-checked', String(idx === clamped));
  });

  updatePreviewForColumn(refs, pkg, clamped);

  if (activeHistoryId) {
    const updated = updateHistoryChosenTitle(activeHistoryId, clamped, undefined, target);
    renderHistoryList(updated.items, updated.notice);
  }

  const chosen = pkg.titles[clamped];
  if (chosen) {
    announce(`Selected title take ${clamped + 1}: ${chosen.text}`);
  }
}

function setWarningBanner(el: HTMLParagraphElement, message?: string): void {
  if (message) {
    el.textContent = message;
    el.hidden = false;
  } else {
    el.textContent = '';
    el.hidden = true;
  }
}

function renderColumn(
  refs: ColumnRefs,
  pkg: PackageContent,
  languageLabel: string,
  chosenIdx: number,
  showColumnBanner: boolean
): void {
  refs.banner.hidden = !showColumnBanner;
  refs.langLabel.textContent = languageLabel;

  // Titles + deterministic title checks
  refs.titlesMeta.textContent = `${pkg.titles.length} takes`;
  setWarningBanner(refs.titlesWarning, pkg.warnings?.titles);
  refs.takesList.replaceChildren();

  pkg.titles.forEach((item, index) => {
    const li = document.createElement('li');
    li.className = 'take-item';

    const selectBtn = document.createElement('button');
    selectBtn.type = 'button';
    selectBtn.className = 'take-select';
    selectBtn.setAttribute('role', 'radio');
    selectBtn.setAttribute('aria-checked', String(index === chosenIdx));

    const hookSpan = document.createElement('span');
    hookSpan.className = 'take-hook';
    hookSpan.textContent = item.hook;

    const textSpan = document.createElement('span');
    textSpan.className = 'take-text';
    textSpan.textContent = item.text;

    const charsSpan = document.createElement('span');
    charsSpan.className = 'take-chars';
    charsSpan.textContent = `${item.text.length} / 70 visible · ${item.text.length} / 100 limit`;

    const check = checkTitle(item.text);
    const checkLine = document.createElement('span');
    checkLine.className = check.issues.length > 0 ? 'title-check-line has-issues' : 'title-check-line';
    checkLine.textContent =
      check.issues.length > 0 ? check.issues.join(' · ') : 'Checks clear';

    selectBtn.append(hookSpan, textSpan, charsSpan, checkLine);

    if (item.warning) {
      const warnP = document.createElement('p');
      warnP.className = 'item-warning';
      warnP.textContent = item.warning;
      selectBtn.appendChild(warnP);
    }

    selectBtn.appendChild(createPencilSvg());
    selectBtn.addEventListener('click', () => {
      selectTitleIndex(refs.target, index);
    });

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'btn-copy';
    copyBtn.textContent = 'Copy';
    copyBtn.setAttribute('aria-label', `Copy ${languageLabel} title take ${index + 1}`);
    copyBtn.addEventListener('click', () => {
      void copyText(copyBtn, item.text, `Title take ${index + 1}`);
    });

    li.append(selectBtn, copyBtn);
    refs.takesList.appendChild(li);
  });

  // Description + studio footer + UTF-8 bytes
  const descWords = countWords(pkg.description);
  const fullDesc = composeFullDescription(pkg.description, footerConfig);
  const descBytes = countUtf8Bytes(fullDesc);
  const footerBlock = buildStudioFooterBlock(footerConfig);

  refs.descriptionMeta.textContent = `${descWords} words (target 80-150)`;
  refs.descriptionBytesMeta.textContent = `${descBytes} / ${MAX_DESCRIPTION_BYTES} bytes`;
  refs.descriptionBytesMeta.classList.toggle('is-over', descBytes > MAX_DESCRIPTION_BYTES);
  setWarningBanner(refs.descriptionWarning, pkg.warnings?.description);
  refs.descriptionBody.textContent = pkg.description;

  if (footerBlock) {
    refs.descriptionFooterPreview.textContent = footerBlock;
    refs.descriptionFooterPreview.hidden = false;
  } else {
    refs.descriptionFooterPreview.textContent = '';
    refs.descriptionFooterPreview.hidden = true;
  }

  // Hashtags + 60 limit counter
  const totalTags = countTotalYouTubeHashtags(pkg.hashtags, fullDesc);
  refs.hashtagsMeta.textContent = `${pkg.hashtags.length} tags, top 3 first`;
  refs.hashtagsLimitMeta.textContent = `${totalTags} / ${MAX_TOTAL_HASHTAGS} total`;
  refs.hashtagsLimitMeta.classList.toggle('is-over', totalTags > MAX_TOTAL_HASHTAGS);
  setWarningBanner(refs.hashtagsWarning, pkg.warnings?.hashtags);
  refs.hashtagsList.replaceChildren();
  pkg.hashtags.forEach((tag, idx) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = idx < 3 ? 'token-chip token-btn is-top' : 'token-chip token-btn';
    chip.textContent = tag;
    chip.setAttribute('aria-label', `Copy hashtag ${tag}`);
    chip.addEventListener('click', () => {
      void copyText(chip, tag, tag);
    });
    refs.hashtagsList.appendChild(chip);
  });

  // Search tags
  const weightedLen = calculateWeightedTagsLength(pkg.tags);
  refs.tagsMeta.textContent = `${weightedLen} / 500 weighted chars`;
  setWarningBanner(refs.tagsWarning, pkg.warnings?.tags);
  refs.tagsList.replaceChildren();
  pkg.tags.forEach((tag) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'token-chip token-btn';
    chip.textContent = tag;
    chip.setAttribute('aria-label', `Copy tag ${tag}`);
    chip.addEventListener('click', () => {
      void copyText(chip, tag, tag);
    });
    refs.tagsList.appendChild(chip);
  });
  refs.tagsLine.textContent = formatTagsBlock(pkg.tags);

  // Thumbnail
  const overlayWords = countWords(pkg.thumbnail.overlayText);
  refs.thumbnailMeta.textContent = `${overlayWords} / 5 words`;
  setWarningBanner(refs.thumbnailWarning, pkg.thumbnail.warning ?? pkg.warnings?.thumbnail);
  refs.thumbnailOverlay.textContent = pkg.thumbnail.overlayText;
  refs.thumbnailConcept.textContent = pkg.thumbnail.concept;

  // Search preview
  updatePreviewForColumn(refs, pkg, chosenIdx);
}

function updateActionControls(): void {
  const hasResult = activeResult !== null;
  undoBtn.disabled = undoStack.length === 0 || isGenerating;
  exportTxtBtn.hidden = !hasResult;
  exportMdBtn.hidden = !hasResult;
  copyAllBtn.hidden = !hasResult;
  refineBarWrap.hidden = !hasResult;
  refineTargetSelect.hidden = !activeResult?.secondary;

  document
    .querySelectorAll<HTMLButtonElement>('[data-section-regen], [data-section-refine-toggle]')
    .forEach((btn) => {
      btn.disabled = isGenerating;
    });
  refineSubmitBtn.disabled = isGenerating;
}

function renderResult(response: GenerateResponse): void {
  activeResult = response;

  sheetError.hidden = true;
  sheetLoading.hidden = true;
  sheetEmpty.hidden = true;
  sheetResults.hidden = false;
  resultModel.textContent = response.model;
  resultModel.hidden = false;

  const hasSecondary = Boolean(response.secondary);
  sheetColumns.classList.toggle('is-dual', hasSecondary);
  secondaryColumnRoot.hidden = !hasSecondary;

  renderColumn(
    primaryRefs,
    response.primary,
    currentLanguage,
    chosenPrimaryIndex,
    hasSecondary
  );

  if (response.secondary) {
    renderColumn(
      secondaryRefs,
      response.secondary.package,
      response.secondary.language,
      chosenSecondaryIndex,
      true
    );
  }

  updateFooterCounters();
  updateActionControls();
  thumbnailStudio.syncPackageOverlay(response.primary.thumbnail.overlayText);
  marketPanel.suggestQuery(topicInput.value.trim());
}

function showError(code: string, message: string): void {
  sheetLoading.hidden = true;
  errorCodeEl.textContent = code;
  errorMessageEl.textContent = message;
  sheetError.hidden = false;
  if (!activeResult) {
    sheetEmpty.hidden = false;
  }
  updateActionControls();
  announce(`${code}: ${message}`);
}

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function reopenHistoryEntry(entry: HistoryEntry): void {
  topicInput.value = entry.input.topic;
  updateTopicCounter();
  setSelectedType(entry.input.type);
  if (LANGUAGES.includes(entry.input.language as Language)) {
    languageSelect.value = entry.input.language;
    currentLanguage = entry.input.language;
  }
  if (TONES.includes(entry.input.tone as Tone)) {
    toneSelect.value = entry.input.tone;
  }
  syncSecondLanguageOptions();
  secondLanguageSelect.value = entry.input.secondLanguage ?? '';
  groundingTextInput.value = entry.input.groundingText ?? '';
  updateGroundingCounter();
  clearCoverArt();

  undoStack = [];
  activeHistoryId = entry.id;
  chosenPrimaryIndex = entry.chosenTitleIndex;
  chosenSecondaryIndex = entry.chosenSecondaryTitleIndex ?? 0;
  renderResult(entry.result);
  closeHistoryDrawer();
  announce(`Reopened saved take for ${entry.input.type} in ${entry.input.language}.`);
}

function resetClearConfirm(): void {
  clearConfirmPending = false;
  historyClearBtn.textContent = 'Clear all';
  historyClearCancelBtn.hidden = true;
}

function renderHistoryList(items: HistoryEntry[], notice?: string): void {
  historyToggleBtn.textContent = `History (${items.length})`;
  if (notice) {
    historyNotice.textContent = notice;
    historyNotice.hidden = false;
  } else {
    historyNotice.textContent = '';
    historyNotice.hidden = true;
  }

  const filtered = searchHistory(items, historySearchInput.value);
  historyList.replaceChildren();
  historyEmpty.hidden = filtered.length > 0;
  historyEmpty.textContent =
    items.length === 0
      ? 'No takes saved yet. Generated packages appear here so you can reopen them without calling the API again.'
      : 'No saved takes match your search.';

  for (const entry of filtered) {
    const li = document.createElement('li');
    li.className = 'history-entry';

    const langBadge = entry.input.secondLanguage
      ? `${entry.input.language} + ${entry.input.secondLanguage}`
      : entry.input.language;

    const meta = document.createElement('div');
    meta.className = 'history-entry-meta';
    meta.textContent = `${entry.input.type} / ${langBadge} / ${entry.input.tone} - ${formatTimestamp(entry.createdAt)}`;

    const chosenTitle =
      entry.result.primary.titles[entry.chosenTitleIndex]?.text ??
      entry.result.primary.titles[0]?.text ??
      'Untitled take';

    const titleEl = document.createElement('p');
    titleEl.className = 'history-entry-title';
    titleEl.textContent = chosenTitle;

    const topicEl = document.createElement('p');
    topicEl.className = 'history-entry-topic';
    topicEl.textContent = entry.input.topic;

    const actions = document.createElement('div');
    actions.className = 'history-entry-actions';

    const reopenBtn = document.createElement('button');
    reopenBtn.type = 'button';
    reopenBtn.className = 'btn-copy btn-small';
    reopenBtn.textContent = 'Reopen';
    reopenBtn.addEventListener('click', () => reopenHistoryEntry(entry));

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'btn-quiet btn-small';
    deleteBtn.textContent = 'Delete';
    deleteBtn.setAttribute('aria-label', `Delete saved take ${chosenTitle}`);
    deleteBtn.addEventListener('click', () => {
      const updated = deleteHistoryEntry(entry.id);
      if (activeHistoryId === entry.id) activeHistoryId = null;
      renderHistoryList(updated.items, updated.notice);
      announce('Deleted saved take.');
    });

    actions.append(reopenBtn, deleteBtn);
    li.append(meta, titleEl, topicEl, actions);
    historyList.appendChild(li);
  }
}

function openHistoryDrawer(): void {
  resetClearConfirm();
  historyImportError.hidden = true;
  historyImportError.textContent = '';
  const loaded = loadHistory();
  renderHistoryList(loaded.items, loaded.notice);
  historyBackdrop.hidden = false;
  historyDrawer.hidden = false;
  historyToggleBtn.setAttribute('aria-expanded', 'true');
  historySearchInput.focus();
}

function closeHistoryDrawer(): void {
  resetClearConfirm();
  historyBackdrop.hidden = true;
  historyDrawer.hidden = true;
  historyToggleBtn.setAttribute('aria-expanded', 'false');
  historyToggleBtn.focus();
}

function validateSlateInputs(): string | null {
  const trimmedTopic = topicInput.value.trim();
  if (!trimmedTopic) {
    topicInput.setAttribute('aria-invalid', 'true');
    topicError.textContent = 'Enter a topic between 1 and 500 characters.';
    topicError.hidden = false;
    topicInput.focus();
    return topicError.textContent;
  }
  if (trimmedTopic.length > MAX_TOPIC_LENGTH) {
    topicInput.setAttribute('aria-invalid', 'true');
    topicError.textContent = `Topic is ${trimmedTopic.length} characters. Trim it to ${MAX_TOPIC_LENGTH} or fewer.`;
    topicError.hidden = false;
    topicInput.focus();
    return topicError.textContent;
  }

  const trimmedGrounding = groundingTextInput.value.trim();
  if (trimmedGrounding.length > MAX_GROUNDING_LENGTH) {
    groundingTextInput.setAttribute('aria-invalid', 'true');
    groundingError.textContent = `Grounding text is ${trimmedGrounding.length} characters (max ${MAX_GROUNDING_LENGTH}).`;
    groundingError.hidden = false;
    byId<HTMLDetailsElement>('grounding-disclosure').open = true;
    groundingTextInput.focus();
    return groundingError.textContent;
  }

  return null;
}

function buildBaseRequestPayload(): Omit<GenerateRequest, 'mode' | 'target'> {
  const secLang = secondLanguageSelect.value as Language | '';
  const grounding = groundingTextInput.value.trim();

  return {
    topic: topicInput.value.trim(),
    type: getSelectedType(),
    language: languageSelect.value as Language,
    tone: toneSelect.value as Tone,
    ...(grounding ? { groundingText: grounding } : {}),
    ...(secLang ? { secondLanguage: secLang } : {}),
    ...(coverArtState
      ? { coverArt: { mimeType: coverArtState.mimeType, data: coverArtState.data } }
      : {}),
  };
}

async function callGenerateApi(
  payload: GenerateRequest,
  loadingText: string
): Promise<void> {
  if (isGenerating) return;

  isGenerating = true;
  switchWorkspaceTab('sheet');
  generateBtn.disabled = true;
  generateBtn.textContent = 'Generating...';
  loadingMessageEl.textContent = loadingText;
  sheetError.hidden = true;
  sheetEmpty.hidden = true;
  sheetLoading.hidden = false;
  updateActionControls();
  announce(loadingText);

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    const key = studioKeyInput.value.trim();
    if (key) {
      headers['x-studio-key'] = key;
    }

    const response = await fetch('/api/generate', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });

    const data = (await response.json()) as GenerateResponse & {
      error?: { code?: string; message?: string };
    };

    if (!response.ok || !data || !data.primary) {
      const code = data?.error?.code ?? 'UPSTREAM';
      const message =
        data?.error?.message ?? 'Could not generate package. Your inputs are still here.';
      if (code === 'UNAUTHORIZED') {
        studioKeyGroup.hidden = false;
        studioKeyInput.focus();
      }
      showError(code, message);
      return;
    }

    if (activeResult) {
      undoStack.push({
        result: activeResult,
        chosenPrimaryIndex,
        chosenSecondaryIndex,
        historyId: activeHistoryId,
      });
      if (undoStack.length > 20) undoStack.shift();
    }

    if (payload.mode === 'full') {
      chosenPrimaryIndex = 0;
      chosenSecondaryIndex = 0;
      currentLanguage = payload.language;
      const saved = saveHistoryEntry(payload, data, 0, undefined, 0);
      activeHistoryId = saved.entry.id;
      renderHistoryList(saved.items, saved.notice);
    } else {
      // Preserve chosen title index within bounds on section/refine updates
      chosenPrimaryIndex = Math.min(chosenPrimaryIndex, data.primary.titles.length - 1);
      if (data.secondary) {
        chosenSecondaryIndex = Math.min(
          chosenSecondaryIndex,
          data.secondary.package.titles.length - 1
        );
      }
      const saved = saveHistoryEntry(
        payload,
        data,
        chosenPrimaryIndex,
        undefined,
        chosenSecondaryIndex
      );
      activeHistoryId = saved.entry.id;
      renderHistoryList(saved.items, saved.notice);
    }

    renderResult(data);
    announce('Package updated.');
  } catch {
    showError(
      'NETWORK',
      navigator.onLine === false
        ? 'You appear to be offline. Reconnect and try again.'
        : 'Network request failed before reaching the server. Check your connection and try again.'
    );
  } finally {
    isGenerating = false;
    generateBtn.disabled = false;
    generateBtn.textContent = 'Generate package';
    sheetLoading.hidden = true;
    updateActionControls();
  }
}

async function submitFullGeneration(): Promise<void> {
  const errMsg = validateSlateInputs();
  if (errMsg) {
    showError('BAD_INPUT', errMsg);
    return;
  }

  topicInput.removeAttribute('aria-invalid');
  topicError.hidden = true;
  groundingTextInput.removeAttribute('aria-invalid');
  groundingError.hidden = true;

  const base = buildBaseRequestPayload();
  await callGenerateApi(
    {
      ...base,
      mode: 'full',
      target: 'primary',
    },
    base.secondLanguage
      ? `Cutting takes in ${base.language} and ${base.secondLanguage}...`
      : 'Drafting 5 title hooks, description, hashtags, search tags, and thumbnail framing.'
  );
}

function wireColumnActions(refs: ColumnRefs): void {
  refs.copyColBtn.addEventListener('click', () => {
    const pkg = getTargetPackage(refs.target);
    if (!pkg) return;
    void copyText(
      refs.copyColBtn,
      formatPackageForCopy(pkg, getChosenIndex(refs.target), footerConfig),
      `${refs.langLabel.textContent} package`
    );
  });

  refs.copyChosenTitleBtn.addEventListener('click', () => {
    const pkg = getTargetPackage(refs.target);
    if (!pkg) return;
    const chosen = pkg.titles[getChosenIndex(refs.target)] ?? pkg.titles[0];
    if (chosen) {
      void copyText(refs.copyChosenTitleBtn, chosen.text, 'Chosen title');
    }
  });

  refs.copyDescriptionBtn.addEventListener('click', () => {
    const pkg = getTargetPackage(refs.target);
    if (!pkg) return;
    void copyText(
      refs.copyDescriptionBtn,
      composeFullDescription(pkg.description, footerConfig),
      'Description'
    );
  });

  refs.copyHashtagsBtn.addEventListener('click', () => {
    const pkg = getTargetPackage(refs.target);
    if (!pkg) return;
    void copyText(refs.copyHashtagsBtn, formatHashtagsBlock(pkg.hashtags), 'Hashtags');
  });

  refs.copyTagsBtn.addEventListener('click', () => {
    const pkg = getTargetPackage(refs.target);
    if (!pkg) return;
    void copyText(refs.copyTagsBtn, formatTagsBlock(pkg.tags), 'Search tags');
  });

  refs.copyOverlayBtn.addEventListener('click', () => {
    const pkg = getTargetPackage(refs.target);
    if (!pkg) return;
    void copyText(refs.copyOverlayBtn, pkg.thumbnail.overlayText, 'Overlay text');
  });

  refs.copyConceptBtn.addEventListener('click', () => {
    const pkg = getTargetPackage(refs.target);
    if (!pkg) return;
    void copyText(refs.copyConceptBtn, pkg.thumbnail.concept, 'Thumbnail concept');
  });

  const setPreviewMode = (mode: 'desktop' | 'mobile') => {
    refs.previewBox.classList.toggle('is-desktop', mode === 'desktop');
    refs.previewBox.classList.toggle('is-mobile', mode === 'mobile');
    refs.previewDesktopBtn.classList.toggle('is-active', mode === 'desktop');
    refs.previewMobileBtn.classList.toggle('is-active', mode === 'mobile');
    refs.previewDesktopBtn.setAttribute('aria-pressed', String(mode === 'desktop'));
    refs.previewMobileBtn.setAttribute('aria-pressed', String(mode === 'mobile'));
    const pkg = getTargetPackage(refs.target);
    if (pkg) {
      updatePreviewForColumn(refs, pkg, getChosenIndex(refs.target));
    }
  };

  refs.previewDesktopBtn.addEventListener('click', () => setPreviewMode('desktop'));
  refs.previewMobileBtn.addEventListener('click', () => setPreviewMode('mobile'));

  // Single-section regenerate buttons
  refs.root.querySelectorAll<HTMLButtonElement>('[data-section-regen]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!activeResult) return;
      const errMsg = validateSlateInputs();
      if (errMsg) {
        showError('BAD_INPUT', errMsg);
        return;
      }
      const section = btn.dataset.sectionRegen as SectionKey;
      const base = buildBaseRequestPayload();
      void callGenerateApi(
        {
          ...base,
          mode: 'regenerate_section',
          section,
          target: refs.target,
          currentPackage: activeResult.primary,
          ...(activeResult.secondary
            ? { secondaryCurrentPackage: activeResult.secondary.package }
            : {}),
        },
        `Regenerating ${section} (${refs.target === 'secondary' ? base.secondLanguage : base.language})...`
      );
    });
  });

  // Single-section refine toggle + form submit
  refs.root.querySelectorAll<HTMLButtonElement>('[data-section-refine-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const section = btn.dataset.sectionRefineToggle as SectionKey;
      const formEl = refs.root.querySelector<HTMLFormElement>(
        `[data-section-refine-form="${section}"]`
      );
      if (!formEl) return;
      const opening = formEl.hidden;
      formEl.hidden = !opening;
      btn.setAttribute('aria-expanded', String(opening));
      if (opening) {
        formEl.querySelector('input')?.focus();
      }
    });
  });

  refs.root.querySelectorAll<HTMLFormElement>('[data-section-refine-form]').forEach((secForm) => {
    secForm.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!activeResult) return;
      const inputEl = secForm.querySelector('input');
      const instruction = inputEl?.value.trim() ?? '';
      if (!instruction) {
        inputEl?.focus();
        return;
      }
      const errMsg = validateSlateInputs();
      if (errMsg) {
        showError('BAD_INPUT', errMsg);
        return;
      }
      const section = secForm.dataset.sectionRefineForm as SectionKey;
      const base = buildBaseRequestPayload();
      void callGenerateApi(
        {
          ...base,
          mode: 'refine',
          section,
          refineInstruction: instruction,
          target: refs.target,
          currentPackage: activeResult.primary,
          ...(activeResult.secondary
            ? { secondaryCurrentPackage: activeResult.secondary.package }
            : {}),
        },
        `Refining ${section}: "${instruction}"...`
      );
    });
  });

  refs.root.querySelectorAll<HTMLButtonElement>('[data-open-studio]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pkg = getTargetPackage(refs.target);
      if (pkg) {
        thumbnailStudio.syncPackageOverlay(pkg.thumbnail.overlayText, true);
      }
      switchWorkspaceTab('studio', true);
    });
  });

  refs.root.querySelectorAll<HTMLButtonElement>('[data-check-title-market]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pkg = getTargetPackage(refs.target);
      const chosen = pkg?.titles[getChosenIndex(refs.target)] ?? pkg?.titles[0];
      switchWorkspaceTab('market', false);
      if (chosen?.text) {
        marketPanel.setQueryAndFocus(chosen.text);
        announce(`Loaded chosen title into YouTube search: ${chosen.text}`);
      }
    });
  });
}

const tabButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.workspace-tabs [role="tab"]'));
const tabPanels: Record<string, HTMLElement | null> = {
  sheet: document.getElementById('panel-sheet'),
  studio: document.getElementById('panel-studio'),
  market: document.getElementById('panel-market'),
};

function switchWorkspaceTab(target: string, moveFocus = false): void {
  const targetPanel = tabPanels[target];
  if (!targetPanel) return;

  tabButtons.forEach((btn) => {
    const isActive = btn.dataset.tabTarget === target;
    btn.setAttribute('aria-selected', String(isActive));
    btn.tabIndex = isActive ? 0 : -1;
    if (isActive && moveFocus) {
      btn.focus();
    }
  });

  Object.entries(tabPanels).forEach(([key, panel]) => {
    if (panel) {
      panel.hidden = key !== target;
    }
  });
}

tabButtons.forEach((btn, idx) => {
  btn.addEventListener('click', () => {
    const target = btn.dataset.tabTarget;
    if (target) switchWorkspaceTab(target);
  });

  btn.addEventListener('keydown', (event) => {
    let nextIdx = idx;
    if (event.key === 'ArrowRight') nextIdx = (idx + 1) % tabButtons.length;
    else if (event.key === 'ArrowLeft') nextIdx = (idx - 1 + tabButtons.length) % tabButtons.length;
    else if (event.key === 'Home') nextIdx = 0;
    else if (event.key === 'End') nextIdx = tabButtons.length - 1;
    else return;

    event.preventDefault();
    const target = tabButtons[nextIdx]?.dataset.tabTarget;
    if (target) switchWorkspaceTab(target, true);
  });
});

document.querySelectorAll<HTMLButtonElement>('[data-switch-tab]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = btn.dataset.switchTab;
    if (target) switchWorkspaceTab(target, true);
  });
});

document.querySelectorAll<HTMLButtonElement>('[data-preset-topic]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const topic = btn.dataset.presetTopic ?? '';
    const type = btn.dataset.presetType as ReleaseType | undefined;
    const lang = btn.dataset.presetLanguage as Language | undefined;
    const tone = btn.dataset.presetTone as Tone | undefined;

    topicInput.value = topic;
    updateTopicCounter();
    if (type && RELEASE_TYPES.includes(type)) setSelectedType(type);
    if (lang && LANGUAGES.includes(lang)) {
      languageSelect.value = lang;
      syncSecondLanguageOptions();
    }
    if (tone && TONES.includes(tone)) {
      toneSelect.value = tone;
    }
    topicInput.focus();
    announce(`Loaded example brief: ${btn.textContent?.trim() ?? 'preset'}.`);
  });
});

document.querySelectorAll<HTMLButtonElement>('[data-refine-preset]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const preset = btn.dataset.refinePreset;
    if (!preset || !activeResult || isGenerating) return;
    refineInput.value = preset;
    refineForm.requestSubmit();
  });
});

wireColumnActions(primaryRefs);
wireColumnActions(secondaryRefs);

// Global slate & contact sheet events
topicInput.addEventListener('input', updateTopicCounter);
groundingTextInput.addEventListener('input', updateGroundingCounter);
languageSelect.addEventListener('change', syncSecondLanguageOptions);

coverArtInput.addEventListener('change', () => {
  const file = coverArtInput.files?.[0];
  if (!file) return;
  coverArtError.hidden = true;
  coverArtError.textContent = '';

  void resizeCoverArtFile(file)
    .then((resized) => {
      if (coverArtState) {
        URL.revokeObjectURL(coverArtState.previewUrl);
      }
      coverArtState = resized;
      coverArtPreview.src = resized.previewUrl;
      coverArtPreviewWrap.hidden = false;
      const kb = Math.max(1, Math.round(resized.byteLength / 1024));
      coverArtMeta.textContent = `${resized.width}x${resized.height} · ${kb} KB`;
      thumbnailStudio.setAttachedCoverArtAvailable(true, async () => coverArtInput.files?.[0] ?? null);
      updateGroundingSummary();
      announce(`Cover art resized to ${resized.width} by ${resized.height} (${kb} KB).`);
    })
    .catch((err) => {
      clearCoverArt();
      coverArtError.textContent =
        err instanceof Error ? err.message : 'Could not process selected cover image.';
      coverArtError.hidden = false;
    });
});

coverArtClearBtn.addEventListener('click', () => {
  clearCoverArt();
  announce('Cover art removed.');
});

const handleFooterInput = () => {
  footerConfig = {
    credits: footerCreditsInput.value,
    links: footerLinksInput.value,
    enabled: footerEnabledInput.checked,
  };
  saveStudioFooter(footerConfig);
  updateFooterCounters();
  if (activeResult) {
    renderResult(activeResult);
  }
};

footerEnabledInput.addEventListener('change', handleFooterInput);
footerCreditsInput.addEventListener('input', handleFooterInput);
footerLinksInput.addEventListener('input', handleFooterInput);

form.addEventListener('submit', (event) => {
  event.preventDefault();
  void submitFullGeneration();
});

form.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
    event.preventDefault();
    void submitFullGeneration();
  }
});

refineForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!activeResult) return;
  const instruction = refineInput.value.trim();
  if (!instruction) {
    refineInput.focus();
    return;
  }
  const errMsg = validateSlateInputs();
  if (errMsg) {
    showError('BAD_INPUT', errMsg);
    return;
  }
  const base = buildBaseRequestPayload();
  const target: TargetColumn =
    activeResult.secondary && refineTargetSelect.value === 'secondary' ? 'secondary' : 'primary';

  void callGenerateApi(
    {
      ...base,
      mode: 'refine',
      refineInstruction: instruction,
      target,
      currentPackage: activeResult.primary,
      ...(activeResult.secondary
        ? { secondaryCurrentPackage: activeResult.secondary.package }
        : {}),
    },
    `Refining package: "${instruction}"...`
  );
});

undoBtn.addEventListener('click', () => {
  const prev = undoStack.pop();
  if (!prev) return;
  chosenPrimaryIndex = prev.chosenPrimaryIndex;
  chosenSecondaryIndex = prev.chosenSecondaryIndex;
  activeHistoryId = prev.historyId;
  renderResult(prev.result);
  announce('Restored previous version.');
});

copyAllBtn.addEventListener('click', () => {
  if (!activeResult) return;
  const primaryText = formatPackageForCopy(
    activeResult.primary,
    chosenPrimaryIndex,
    footerConfig
  );
  const fullText = activeResult.secondary
    ? `${currentLanguage}\n\n${primaryText}\n\n----------------------------------------\n\n${activeResult.secondary.language}\n\n${formatPackageForCopy(
        activeResult.secondary.package,
        chosenSecondaryIndex,
        footerConfig
      )}`
    : primaryText;
  void copyText(copyAllBtn, fullText, 'Full package');
});

exportTxtBtn.addEventListener('click', () => {
  if (!activeResult) return;
  const content = formatPackageAsTxt(activeResult, {
    primaryLanguage: currentLanguage,
    chosenPrimaryIndex,
    chosenSecondaryIndex,
    footer: footerConfig,
  });
  const filename = buildExportFilename(activeResult.primary, chosenPrimaryIndex, 'txt');
  triggerDownload(filename, content, 'text/plain;charset=utf-8');
  announce(`Exported ${filename}.`);
});

exportMdBtn.addEventListener('click', () => {
  if (!activeResult) return;
  const content = formatPackageAsMarkdown(activeResult, {
    primaryLanguage: currentLanguage,
    chosenPrimaryIndex,
    chosenSecondaryIndex,
    footer: footerConfig,
  });
  const filename = buildExportFilename(activeResult.primary, chosenPrimaryIndex, 'md');
  triggerDownload(filename, content, 'text/markdown;charset=utf-8');
  announce(`Exported ${filename}.`);
});

themeToggleBtn.addEventListener('click', () => {
  const current = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  applyThemePreference(current === 'dark' ? 'light' : 'dark', themeToggleBtn);
});

// History drawer interactions
historyToggleBtn.addEventListener('click', openHistoryDrawer);
historyCloseBtn.addEventListener('click', closeHistoryDrawer);
historyBackdrop.addEventListener('click', closeHistoryDrawer);

historySearchInput.addEventListener('input', () => {
  const loaded = loadHistory();
  renderHistoryList(loaded.items, loaded.notice);
});

historyExportBtn.addEventListener('click', () => {
  const json = exportHistoryJson();
  triggerDownload('frameflow-history.json', json, 'application/json;charset=utf-8');
  announce('Exported history JSON.');
});

historyImportInput.addEventListener('change', () => {
  const file = historyImportInput.files?.[0];
  if (!file) return;
  historyImportError.hidden = true;
  historyImportError.textContent = '';

  void file
    .text()
    .then((raw) => {
      const result = importHistoryJson(raw);
      historyImportInput.value = '';
      if (!result.ok) {
        historyImportError.textContent = result.error ?? 'Could not import history JSON.';
        historyImportError.hidden = false;
        return;
      }
      renderHistoryList(result.items, result.notice);
      announce(`Imported ${result.addedCount} saved takes.`);
    })
    .catch(() => {
      historyImportInput.value = '';
      historyImportError.textContent = 'Could not read selected file.';
      historyImportError.hidden = false;
    });
});

historyClearBtn.addEventListener('click', () => {
  if (!clearConfirmPending) {
    clearConfirmPending = true;
    historyClearBtn.textContent = 'Confirm clear?';
    historyClearCancelBtn.hidden = false;
    return;
  }
  const res = clearHistory();
  activeHistoryId = null;
  resetClearConfirm();
  renderHistoryList(res.items, res.notice);
  announce('Cleared all saved history.');
});

historyClearCancelBtn.addEventListener('click', resetClearConfirm);

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !historyDrawer.hidden) {
    event.preventDefault();
    closeHistoryDrawer();
  }
});

// Initialize UI state
applyThemePreference(readThemePreference(), themeToggleBtn);
syncSecondLanguageOptions();
updateTopicCounter();
updateGroundingCounter();
footerEnabledInput.checked = footerConfig.enabled;
footerCreditsInput.value = footerConfig.credits;
footerLinksInput.value = footerConfig.links;
updateFooterCounters();
updateActionControls();
const initialHistory = loadHistory();
renderHistoryList(initialHistory.items, initialHistory.notice);
