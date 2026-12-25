import type { MarketResponse } from '../lib/schemas';

const CLIENT_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

interface ClientMarketCacheItem {
  data: MarketResponse;
  expiresAtMs: number;
}

export interface MarketPanelController {
  suggestQuery: (queryText: string) => void;
  setQueryAndFocus: (queryText: string) => void;
}

function formatViews(viewCount: string | null): string {
  if (viewCount === null) return 'Views hidden';
  const parsed = Number(viewCount);
  if (!Number.isFinite(parsed)) return `${viewCount} views`;
  return `${new Intl.NumberFormat(undefined).format(parsed)} views`;
}

function formatPublishDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function normalizeQuery(q: string): string {
  return q.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Wires the conditional YouTube market panel if present in the DOM.
 * Strictly runs only on explicit user Submit/Search click and caches responses for 6h.
 */
export function initMarketPanel(options: {
  getStudioKey: () => string;
  onUnauthorized: () => void;
  announce: (message: string) => void;
}): MarketPanelController {
  const panel = document.getElementById('market-panel');
  if (!panel) {
    return {
      suggestQuery: () => {},
      setQueryAndFocus: () => {},
    };
  }

  const form = document.getElementById('market-form') as HTMLFormElement;
  const queryInput = document.getElementById('market-query') as HTMLInputElement;
  const searchBtn = document.getElementById('market-search-btn') as HTMLButtonElement;
  const errorBox = document.getElementById('market-error') as HTMLDivElement;
  const errorCode = document.getElementById('market-error-code') as HTMLSpanElement;
  const errorMsg = document.getElementById('market-error-message') as HTMLParagraphElement;
  const loadingBox = document.getElementById('market-loading') as HTMLDivElement;
  const emptyText = document.getElementById('market-empty') as HTMLParagraphElement;
  const resultsWrap = document.getElementById('market-results') as HTMLDivElement;
  const statusMeta = document.getElementById('market-status-meta') as HTMLParagraphElement;
  const listEl = document.getElementById('market-list') as HTMLUListElement;

  const clientCache = new Map<string, ClientMarketCacheItem>();
  let isSearching = false;

  const showError = (code: string, message: string) => {
    loadingBox.hidden = true;
    errorCode.textContent = code;
    errorMsg.textContent = message;
    errorBox.hidden = false;
    options.announce(`${code}: ${message}`);
  };

  const renderResults = (data: MarketResponse, cachedClientSide: boolean) => {
    errorBox.hidden = true;
    loadingBox.hidden = true;
    emptyText.hidden = true;
    resultsWrap.hidden = false;

    const cacheTag = cachedClientSide || data.cached ? 'Cached (6h window)' : 'Fresh YouTube search';
    statusMeta.textContent = `${data.source} data · ${data.videos.length} video${data.videos.length === 1 ? '' : 's'} · ${cacheTag}`;

    listEl.replaceChildren();
    if (data.videos.length === 0) {
      emptyText.textContent = 'YouTube returned no matching public videos for this query.';
      emptyText.hidden = false;
      resultsWrap.hidden = true;
      return;
    }

    for (const video of data.videos) {
      const li = document.createElement('li');
      li.className = 'market-item';

      const link = document.createElement('a');
      link.className = 'market-video-link';
      link.href = video.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = video.title;

      const meta = document.createElement('p');
      meta.className = 'market-video-meta';
      meta.textContent = `${video.channelTitle} · ${formatViews(video.viewCount)} · ${formatPublishDate(video.publishedAt)}`;

      li.append(link, meta);
      listEl.appendChild(li);
    }
  };

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (isSearching) return;

    const rawQ = queryInput.value.trim();
    if (!rawQ) {
      showError('BAD_INPUT', 'Enter search keywords before clicking Search YouTube.');
      queryInput.focus();
      return;
    }

    const cacheKey = normalizeQuery(rawQ);
    const cached = clientCache.get(cacheKey);
    const now = Date.now();
    if (cached && cached.expiresAtMs > now) {
      renderResults(cached.data, true);
      options.announce(`Loaded ${cached.data.videos.length} cached YouTube videos.`);
      return;
    }

    isSearching = true;
    searchBtn.disabled = true;
    searchBtn.textContent = 'Searching...';
    errorBox.hidden = true;
    emptyText.hidden = true;
    loadingBox.hidden = false;

    const headers: Record<string, string> = {};
    const key = options.getStudioKey();
    if (key) {
      headers['x-studio-key'] = key;
    }

    void fetch(`/api/market?q=${encodeURIComponent(rawQ)}`, {
      method: 'GET',
      headers,
    })
      .then(async (res) => {
        const data = (await res.json()) as MarketResponse & {
          error?: { code?: string; message?: string };
        };
        if (!res.ok || !Array.isArray(data.videos)) {
          const code = data?.error?.code ?? 'UPSTREAM';
          const message = data?.error?.message ?? 'Could not fetch YouTube results.';
          if (code === 'UNAUTHORIZED') {
            options.onUnauthorized();
          }
          showError(code, message);
          return;
        }

        clientCache.set(cacheKey, {
          data,
          expiresAtMs: Date.now() + CLIENT_CACHE_TTL_MS,
        });
        renderResults(data, false);
        options.announce(`Loaded ${data.videos.length} YouTube videos.`);
      })
      .catch(() => {
        showError(
          'NETWORK',
          navigator.onLine === false
            ? 'You appear to be offline. Reconnect and click Search YouTube again.'
            : 'Network request failed before reaching the server.'
        );
      })
      .finally(() => {
        isSearching = false;
        searchBtn.disabled = false;
        searchBtn.textContent = 'Search YouTube';
        loadingBox.hidden = true;
      });
  });

  return {
    suggestQuery(queryText: string) {
      if (!queryInput.value.trim() && queryText.trim()) {
        queryInput.value = queryText.trim().slice(0, 160);
      }
    },
    setQueryAndFocus(queryText: string) {
      const cleaned = queryText.trim().slice(0, 160);
      if (cleaned) {
        queryInput.value = cleaned;
      }
      queryInput.focus();
    },
  };
}
