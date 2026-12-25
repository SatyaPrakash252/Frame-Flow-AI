import '../lib/zod-config';
import {
  formatHashtagsBlock,
  formatPackageForCopy,
  formatTagsBlock,
} from '../lib/formatters';
import {
  loadHistory,
  saveHistoryEntry,
  updateHistoryChosenTitle,
  type HistoryEntry,
} from '../lib/history';
import {
  calculateWeightedTagsLength,
  countWords,
  LANGUAGES,
  MAX_TOPIC_LENGTH,
  RELEASE_TYPES,
  TONES,
  type GenerateResponse,
  type Language,
  type PackageContent,
  type ReleaseType,
  type SlateInput,
  type Tone,
} from '../lib/schemas';

const THEME_STORAGE_KEY = 'frameflow.theme.v1';

const SVG_NS = 'http://www.w3.org/2000/svg';

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing required element #${id}`);
  }
  return el as T;
}

const form = byId<HTMLFormElement>('slate-form');
const topicInput = byId<HTMLTextAreaElement>('topic');
const topicCounter = byId<HTMLSpanElement>('topic-counter');
const topicError = byId<HTMLParagraphElement>('topic-error');
const languageSelect = byId<HTMLSelectElement>('language');
const toneSelect = byId<HTMLSelectElement>('tone');
const studioKeyGroup = byId<HTMLDivElement>('studio-key-group');
const studioKeyInput = byId<HTMLInputElement>('studio-key');
const generateBtn = byId<HTMLButtonElement>('generate-btn');

const themeToggleBtn = byId<HTMLButtonElement>('theme-toggle-btn');
const historyToggleBtn = byId<HTMLButtonElement>('history-toggle-btn');
const historyBackdrop = byId<HTMLDivElement>('history-backdrop');
const historyDrawer = byId<HTMLElement>('history-drawer');
const historyCloseBtn = byId<HTMLButtonElement>('history-close-btn');
const historyNotice = byId<HTMLParagraphElement>('history-notice');
const historyEmpty = byId<HTMLParagraphElement>('history-empty');
const historyList = byId<HTMLUListElement>('history-list');

const liveStatus = byId<HTMLDivElement>('live-status');
const resultModel = byId<HTMLSpanElement>('result-model');
const copyAllBtn = byId<HTMLButtonElement>('copy-all-btn');
const sheetError = byId<HTMLDivElement>('sheet-error');
const errorCodeEl = byId<HTMLSpanElement>('error-code');
const errorMessageEl = byId<HTMLParagraphElement>('error-message');
const sheetLoading = byId<HTMLDivElement>('sheet-loading');
const sheetEmpty = byId<HTMLDivElement>('sheet-empty');
const sheetResults = byId<HTMLDivElement>('sheet-results');

const titlesMeta = byId<HTMLSpanElement>('titles-meta');
const titlesWarning = byId<HTMLParagraphElement>('titles-warning');
const takesList = byId<HTMLUListElement>('takes-list');
const copyChosenTitleBtn = byId<HTMLButtonElement>('copy-chosen-title-btn');

const descriptionMeta = byId<HTMLSpanElement>('description-meta');
const descriptionWarning = byId<HTMLParagraphElement>('description-warning');
const descriptionBody = byId<HTMLParagraphElement>('description-body');
const copyDescriptionBtn = byId<HTMLButtonElement>('copy-description-btn');

const hashtagsMeta = byId<HTMLSpanElement>('hashtags-meta');
const hashtagsWarning = byId<HTMLParagraphElement>('hashtags-warning');
const hashtagsList = byId<HTMLDivElement>('hashtags-list');
const copyHashtagsBtn = byId<HTMLButtonElement>('copy-hashtags-btn');

const tagsMeta = byId<HTMLSpanElement>('tags-meta');
const tagsWarning = byId<HTMLParagraphElement>('tags-warning');
const tagsList = byId<HTMLDivElement>('tags-list');
const tagsLine = byId<HTMLParagraphElement>('tags-line');
const copyTagsBtn = byId<HTMLButtonElement>('copy-tags-btn');

const thumbnailMeta = byId<HTMLSpanElement>('thumbnail-meta');
const thumbnailWarning = byId<HTMLParagraphElement>('thumbnail-warning');
const thumbnailOverlay = byId<HTMLParagraphElement>('thumbnail-overlay');
const thumbnailConcept = byId<HTMLParagraphElement>('thumbnail-concept');
const copyOverlayBtn = byId<HTMLButtonElement>('copy-overlay-btn');
const copyConceptBtn = byId<HTMLButtonElement>('copy-concept-btn');

let activeResult: GenerateResponse | null = null;
let activeHistoryId: string | null = null;
let chosenTitleIndex = 0;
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

function readThemePreference(): 'light' | 'dark' {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'dark' || stored === 'light') return stored;
  } catch {
    // Storage blocked: fall back to system preference.
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyTheme(theme: 'light' | 'dark'): void {
  document.documentElement.dataset.theme = theme;
  themeToggleBtn.setAttribute('aria-pressed', String(theme === 'dark'));
  themeToggleBtn.textContent = theme === 'dark' ? 'Light' : 'Dark';
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore when storage is blocked.
  }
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

function selectTitleIndex(index: number): void {
  if (!activeResult) return;
  const maxIndex = activeResult.primary.titles.length - 1;
  chosenTitleIndex = Math.max(0, Math.min(index, maxIndex));

  const buttons = takesList.querySelectorAll<HTMLButtonElement>('.take-select');
  buttons.forEach((btn, idx) => {
    btn.setAttribute('aria-checked', String(idx === chosenTitleIndex));
  });

  if (activeHistoryId) {
    const updated = updateHistoryChosenTitle(activeHistoryId, chosenTitleIndex);
    renderHistoryList(updated.items, updated.notice);
  }

  const chosen = activeResult.primary.titles[chosenTitleIndex];
  if (chosen) {
    announce(`Selected title take ${chosenTitleIndex + 1}: ${chosen.text}`);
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

function renderPackage(response: GenerateResponse): void {
  activeResult = response;
  const pkg: PackageContent = response.primary;

  sheetError.hidden = true;
  sheetLoading.hidden = true;
  sheetEmpty.hidden = true;
  sheetResults.hidden = false;
  copyAllBtn.hidden = false;
  resultModel.textContent = response.model;
  resultModel.hidden = false;

  // Titles
  titlesMeta.textContent = `${pkg.titles.length} takes`;
  setWarningBanner(titlesWarning, pkg.warnings?.titles);
  takesList.replaceChildren();

  pkg.titles.forEach((item, index) => {
    const li = document.createElement('li');
    li.className = 'take-item';

    const selectBtn = document.createElement('button');
    selectBtn.type = 'button';
    selectBtn.className = 'take-select';
    selectBtn.setAttribute('role', 'radio');
    selectBtn.setAttribute('aria-checked', String(index === chosenTitleIndex));

    const hookSpan = document.createElement('span');
    hookSpan.className = 'take-hook';
    hookSpan.textContent = item.hook;

    const textSpan = document.createElement('span');
    textSpan.className = 'take-text';
    textSpan.textContent = item.text;

    const charsSpan = document.createElement('span');
    charsSpan.className = 'take-chars';
    charsSpan.textContent = `${item.text.length} / 70 chars`;

    selectBtn.append(hookSpan, textSpan, charsSpan);

    if (item.warning) {
      const warnP = document.createElement('p');
      warnP.className = 'item-warning';
      warnP.textContent = item.warning;
      selectBtn.appendChild(warnP);
    }

    selectBtn.appendChild(createPencilSvg());
    selectBtn.addEventListener('click', () => {
      selectTitleIndex(index);
    });

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'btn-copy';
    copyBtn.textContent = 'Copy';
    copyBtn.setAttribute('aria-label', `Copy title take ${index + 1}`);
    copyBtn.addEventListener('click', () => {
      void copyText(copyBtn, item.text, `Title take ${index + 1}`);
    });

    li.append(selectBtn, copyBtn);
    takesList.appendChild(li);
  });

  // Description
  const descWords = countWords(pkg.description);
  descriptionMeta.textContent = `${descWords} words (target 80-150)`;
  setWarningBanner(descriptionWarning, pkg.warnings?.description);
  descriptionBody.textContent = pkg.description;

  // Hashtags
  hashtagsMeta.textContent = `${pkg.hashtags.length} tags, top 3 first`;
  setWarningBanner(hashtagsWarning, pkg.warnings?.hashtags);
  hashtagsList.replaceChildren();
  pkg.hashtags.forEach((tag, idx) => {
    const chip = document.createElement('span');
    chip.className = idx < 3 ? 'token-chip is-top' : 'token-chip';
    chip.textContent = tag;
    hashtagsList.appendChild(chip);
  });

  // Search tags
  const weightedLen = calculateWeightedTagsLength(pkg.tags);
  tagsMeta.textContent = `${weightedLen} / 500 weighted chars`;
  setWarningBanner(tagsWarning, pkg.warnings?.tags);
  tagsList.replaceChildren();
  pkg.tags.forEach((tag) => {
    const chip = document.createElement('span');
    chip.className = 'token-chip';
    chip.textContent = tag;
    tagsList.appendChild(chip);
  });
  tagsLine.textContent = formatTagsBlock(pkg.tags);

  // Thumbnail
  const overlayWords = countWords(pkg.thumbnail.overlayText);
  thumbnailMeta.textContent = `${overlayWords} / 5 words`;
  setWarningBanner(thumbnailWarning, pkg.thumbnail.warning ?? pkg.warnings?.thumbnail);
  thumbnailOverlay.textContent = pkg.thumbnail.overlayText;
  thumbnailConcept.textContent = pkg.thumbnail.concept;
}

function showError(code: string, message: string): void {
  sheetLoading.hidden = true;
  errorCodeEl.textContent = code;
  errorMessageEl.textContent = message;
  sheetError.hidden = false;
  if (!activeResult) {
    sheetEmpty.hidden = false;
  }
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
  }
  if (TONES.includes(entry.input.tone as Tone)) {
    toneSelect.value = entry.input.tone;
  }

  activeHistoryId = entry.id;
  chosenTitleIndex = entry.chosenTitleIndex;
  renderPackage(entry.result);
  closeHistoryDrawer();
  announce(`Reopened saved take for ${entry.input.type} in ${entry.input.language}.`);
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

  historyList.replaceChildren();
  historyEmpty.hidden = items.length > 0;

  for (const entry of items) {
    const li = document.createElement('li');
    li.className = 'history-entry';

    const meta = document.createElement('div');
    meta.className = 'history-entry-meta';
    meta.textContent = `${entry.input.type} / ${entry.input.language} / ${entry.input.tone} - ${formatTimestamp(entry.createdAt)}`;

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
    reopenBtn.className = 'btn-copy';
    reopenBtn.textContent = 'Reopen';
    reopenBtn.addEventListener('click', () => reopenHistoryEntry(entry));

    actions.appendChild(reopenBtn);
    li.append(meta, titleEl, topicEl, actions);
    historyList.appendChild(li);
  }
}

function openHistoryDrawer(): void {
  const loaded = loadHistory();
  renderHistoryList(loaded.items, loaded.notice);
  historyBackdrop.hidden = false;
  historyDrawer.hidden = false;
  historyToggleBtn.setAttribute('aria-expanded', 'true');
  historyCloseBtn.focus();
}

function closeHistoryDrawer(): void {
  historyBackdrop.hidden = true;
  historyDrawer.hidden = true;
  historyToggleBtn.setAttribute('aria-expanded', 'false');
  historyToggleBtn.focus();
}

function validateTopicClient(): string | null {
  const trimmed = topicInput.value.trim();
  if (!trimmed) {
    return 'Enter a topic between 1 and 500 characters.';
  }
  if (trimmed.length > MAX_TOPIC_LENGTH) {
    return `Topic is ${trimmed.length} characters. Trim it to ${MAX_TOPIC_LENGTH} or fewer.`;
  }
  return null;
}

async function submitGeneration(): Promise<void> {
  if (isGenerating) return;

  const clientValidationMsg = validateTopicClient();
  if (clientValidationMsg) {
    topicInput.setAttribute('aria-invalid', 'true');
    topicError.textContent = clientValidationMsg;
    topicError.hidden = false;
    showError('BAD_INPUT', clientValidationMsg);
    topicInput.focus();
    return;
  }

  topicInput.removeAttribute('aria-invalid');
  topicError.hidden = true;
  topicError.textContent = '';

  const payload: SlateInput = {
    topic: topicInput.value.trim(),
    type: getSelectedType(),
    language: languageSelect.value as Language,
    tone: toneSelect.value as Tone,
  };

  isGenerating = true;
  generateBtn.disabled = true;
  generateBtn.textContent = 'Generating...';
  sheetError.hidden = true;
  sheetEmpty.hidden = true;
  sheetLoading.hidden = false;
  announce('Generating YouTube package.');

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

    chosenTitleIndex = 0;
    const saved = saveHistoryEntry(payload, data, 0);
    activeHistoryId = saved.entry.id;
    renderHistoryList(saved.items, saved.notice);
    renderPackage(data);
    announce('Package ready. First title take circled.');
  } catch {
    showError(
      'NETWORK',
      navigator.onLine === false
        ? 'You appear to be offline. Reconnect and press Generate again.'
        : 'Network request failed before reaching the server. Check your connection and try again.'
    );
  } finally {
    isGenerating = false;
    generateBtn.disabled = false;
    generateBtn.textContent = 'Generate package';
    sheetLoading.hidden = true;
  }
}

// Event wiring
topicInput.addEventListener('input', updateTopicCounter);

form.addEventListener('submit', (event) => {
  event.preventDefault();
  void submitGeneration();
});

form.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
    event.preventDefault();
    void submitGeneration();
  }
});

themeToggleBtn.addEventListener('click', () => {
  const current = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  applyTheme(current === 'dark' ? 'light' : 'dark');
});

historyToggleBtn.addEventListener('click', openHistoryDrawer);
historyCloseBtn.addEventListener('click', closeHistoryDrawer);
historyBackdrop.addEventListener('click', closeHistoryDrawer);

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !historyDrawer.hidden) {
    event.preventDefault();
    closeHistoryDrawer();
  }
});

copyAllBtn.addEventListener('click', () => {
  if (!activeResult) return;
  void copyText(copyAllBtn, formatPackageForCopy(activeResult.primary, chosenTitleIndex), 'Full package');
});

copyChosenTitleBtn.addEventListener('click', () => {
  if (!activeResult) return;
  const chosen = activeResult.primary.titles[chosenTitleIndex] ?? activeResult.primary.titles[0];
  if (chosen) {
    void copyText(copyChosenTitleBtn, chosen.text, 'Chosen title');
  }
});

copyDescriptionBtn.addEventListener('click', () => {
  if (!activeResult) return;
  void copyText(copyDescriptionBtn, activeResult.primary.description, 'Description');
});

copyHashtagsBtn.addEventListener('click', () => {
  if (!activeResult) return;
  void copyText(
    copyHashtagsBtn,
    formatHashtagsBlock(activeResult.primary.hashtags),
    'Hashtags'
  );
});

copyTagsBtn.addEventListener('click', () => {
  if (!activeResult) return;
  void copyText(copyTagsBtn, formatTagsBlock(activeResult.primary.tags), 'Search tags');
});

copyOverlayBtn.addEventListener('click', () => {
  if (!activeResult) return;
  void copyText(copyOverlayBtn, activeResult.primary.thumbnail.overlayText, 'Overlay text');
});

copyConceptBtn.addEventListener('click', () => {
  if (!activeResult) return;
  void copyText(copyConceptBtn, activeResult.primary.thumbnail.concept, 'Thumbnail concept');
});

// Initialize state on load
applyTheme(readThemePreference());
updateTopicCounter();
const initialHistory = loadHistory();
renderHistoryList(initialHistory.items, initialHistory.notice);
