<div align="center">

# FrameFlow AI

**Cutting-room YouTube release workbench for AI film and music studios.**

Take a song, short film, or trailer brief and walk out with ready-to-paste YouTube titles, descriptions, hashtags, search tags, `1280×720` JPG thumbnails, and live YouTube market lookups — in under two minutes.

[Live App](https://frame-flow-ai-umber.vercel.app) · [Privacy & Terms](https://frame-flow-ai-umber.vercel.app/privacy-terms) · [Workbench Tour](#workbench-tour) · [Architecture](#architecture--security) · [Quick Start](#quick-start) · [Deploy](#deploy-to-vercel)

[![Live on Vercel](https://img.shields.io/badge/Live-Vercel%20Production-17191C?style=flat-square&logo=vercel&logoColor=F4F5F2)](https://frame-flow-ai-umber.vercel.app)
[![GitHub Repo](https://img.shields.io/badge/Source-GitHub-17191C?style=flat-square&logo=github&logoColor=F4F5F2)](https://github.com/SatyaPrakash252/Frame-Flow-AI)
[![Astro 7](https://img.shields.io/badge/Astro-7.5-17191C?style=flat-square&logo=astro&logoColor=F4F5F2)](https://astro.build)
[![TypeScript Strict](https://img.shields.io/badge/TypeScript-6.0%20Strict-2233CC?style=flat-square&logo=typescript&logoColor=F4F5F2)](https://www.typescriptlang.org)
[![Google Gemini](https://img.shields.io/badge/AI-Google%20Gemini-2233CC?style=flat-square&logo=googlegemini&logoColor=F4F5F2)](https://ai.google.dev)
[![YouTube Data API v3](https://img.shields.io/badge/Search-YouTube%20Data%20API%20v3-D93838?style=flat-square&logo=youtube&logoColor=F4F5F2)](https://developers.google.com/youtube/v3)

</div>

---

## Preview

> *The cutting room pairs a persistent **Slate** on the left with a focused three-tab **Workbench** on the right, available in paper-stock Light and low-glare Dark themes.*

### Contact Sheet (Light Theme)

![FrameFlow AI Contact Sheet generating 5 distinct title hooks and metadata in English](docs/preview-contact-sheet.png)

### Thumbnail Studio (Dark Theme)

![FrameFlow AI browser-only 1280x720 Thumbnail Studio with overlay typography, safe guides, and 168px feed preview](docs/preview-thumbnail-studio.png)

---

## Workbench Tour

Uploading a release to YouTube Studio shouldn't require juggling spreadsheets, prompt docs, and image editors. FrameFlow AI puts inputs on **The slate** and organizes deliverables into three dedicated tabs:

| Workspace | What it does | Key guarantees |
| --- | --- | --- |
| **Contact sheet** | Drafts **5 distinct title hooks** (`<= 70` chars each), an `80–150` word description, `10–12` hashtags, weighted search tags (`<= 500` chars), and thumbnail framing copy. | Grease-pencil title selection, deterministic lint checks (length `70`/`100`, `<` / `>`, shouting caps, repeated words), clickable single-tag copy, Desktop/Mobile search previews, Studio Footer live counters (`5000` bytes / `60` hashtags), and `.txt` / `.md` export. |
| **Thumbnail studio** | Runs **100% client-side** on an HTML5 `1280×720` Canvas — drop a still image or pull cover art + overlay text directly from the Contact sheet. | `3×3` placement reticle, font size & outline sliders, ink swatches + **Flip ink**, toggleable YouTube **Safe guides**, live `168 px` feed readability check, and adaptive quality JPEG export strictly `< 2 MB`. |
| **YouTube market** | Displays up to `10` real existing YouTube videos (`title`, `channel`, `views`, `date`, direct watch link) for a brief or chosen title. | Queries `search.list` + `videos.list` **only when clicked** (or via **Check YouTube**), caches normalized queries for **6 hours**, derives **zero scores**, links [YouTube Terms & Privacy](https://frame-flow-ai-umber.vercel.app/privacy-terms), and hides cleanly if `YOUTUBE_API_KEY` is unset. |

---

## Capabilities

- **Four Studio Languages + Bilingual View** — Generate packages in **English**, **Hindi** (Devanagari), **Hinglish**, or **Odia** (`ଓଡ଼ିଆ`) across `Cinematic`, `Emotional`, `Playful`, and `Mysterious` tones, with an optional second language rendered column-by-column.
- **Script & Meaning Preservation** — Prompts instruct idiomatic writing that preserves core noun meanings across Indic scripts, checked automatically by script-fidelity tests.
- **Multimodal Grounding** — Paste up to `4,000` characters of lyrics, screenplay beats, or synopsis, plus optional cover art resized in-browser (`<= 1024 px`, `< 1 MB`) and verified server-side by JPEG/PNG/WebP magic bytes.
- **Surgical Editing & Undo** — Regenerate any single section (`titles`, `description`, `hashtags` keeping the top 3 core tags anchored, `tags`, or `thumbnail`), apply quick refine pills or custom instructions (`<= 160` chars), and roll back via **Undo**.
- **Zero-Account Local History** — Stored in versioned `localStorage` (`frameflow.history.v1`, falling back safely to in-memory storage if storage is blocked or full) with search, reopen, delete, two-step clear, and Zod-validated JSON import/export.
- **Keyboard & Mobile Ready** — `Ctrl/Cmd+Enter` submits from anywhere on **The slate**; tab arrow navigation, responsive stacking down to `320 px`, and full keyboard control with zero sideways scroll.

---

## Architecture & Security

```mermaid
flowchart LR
  UI["Browser UI (The Slate + 3-Tab Workbench)"] -->|"POST /api/generate (JSON)"| GEN["src/pages/api/generate.ts"]
  GEN -->|"Zod + 45s deadline + 1 retry"| GEM["Google Gemini API"]
  UI -->|"GET /api/market?q="| MKT["src/pages/api/market.ts"]
  MKT -->|"6h memory + CDN cache"| YT["YouTube Data API v3"]
  UI -->|"Client-only 2D Canvas"| IMG["1280x720 JPG Export (< 2 MB)"]
  UI <-->|"localStorage / memory fallback"| HIST["History & Studio Footer"]
```

- **Strict Server-Only Secrets** — Gemini ([`src/lib/gemini.ts`](src/lib/gemini.ts)) and YouTube ([`src/lib/youtube.ts`](src/lib/youtube.ts)) execute exclusively inside server endpoints against fixed origins (`googleapis.com` / `@google/genai`). Secrets are never bundled into client assets.
- **Schema Validation & Sanitization** — Every request and AI/YouTube response passes strict Zod validation ([`src/lib/schemas.ts`](src/lib/schemas.ts)). Angle brackets are stripped, structured errors map cleanly to `{ error: { code, message } }` ([`src/lib/errors.ts`](src/lib/errors.ts)), and the DOM is updated exclusively via `textContent` (never `innerHTML` or `set:html`).
- **Optional Access Gate** — Setting `STUDIO_KEY` enforces constant-time `x-studio-key` verification in [`src/lib/auth.ts`](src/lib/auth.ts) across both API routes.
- **Hardened HTTP Headers** — Configured across [`src/middleware.ts`](src/middleware.ts) and [`vercel.json`](vercel.json): strict `Content-Security-Policy` (no `'unsafe-inline'` scripts in production, `frame-ancestors 'none'`), `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `X-Frame-Options: DENY`, and `default-src 'none'` on API JSON responses.

<details>
<summary><strong>Repository structure & adapter design</strong></summary>

```text
├── docs/                           # README preview screenshots
├── scripts/
│   └── start-e2e-server.mjs        # Builds E2E=1 Node standalone bundle & launches entry.mjs
├── src/
│   ├── components/
│   │   ├── SlateForm.astro         # Release inputs, grounding uploads & Studio Footer drawer triggers
│   │   ├── ContactSheet.astro      # Generated takes, lint indicators, exports & search preview
│   │   ├── ThumbnailStudio.astro   # Browser Canvas studio controls & 168px feed preview
│   │   ├── MarketPanel.astro       # YouTube market search tab & compliance attribution
│   │   └── HistoryDrawer.astro     # Versioned local history search, import & export
│   ├── lib/
│   │   ├── auth.ts                 # Constant-time STUDIO_KEY validation
│   │   ├── env.ts                  # Dev .env loader (no static bundling)
│   │   ├── errors.ts               # AppError & normalized API error HTTP mapping
│   │   ├── footer-store.ts         # Local Studio Footer persistence + live YouTube counters
│   │   ├── formatters.ts           # Clipboard & .txt / .md package serialization
│   │   ├── gemini.ts               # Gemini client, prompts, retry & 45s deadline logic
│   │   ├── history.ts              # Versioned history schema & quota-safe store
│   │   ├── image-resize.ts         # In-browser <=1024px / <1MB cover art scaler
│   │   ├── schemas.ts              # Shared Zod contracts & weighted tag limits
│   │   ├── theme.ts                # Light/Dark cutting-room theme toggle
│   │   ├── thumbnail-studio.ts     # Pure math & 1280x720 <2MB JPG Canvas renderer
│   │   ├── title-check.ts          # Deterministic YouTube title checks (no AI)
│   │   ├── youtube.ts              # search.list + videos.list fetcher + 6h normalized cache
│   │   └── zod-config.ts           # Safe Zod CSP runtime config
│   ├── pages/
│   │   ├── api/
│   │   │   ├── generate.ts         # POST /api/generate
│   │   │   └── market.ts           # GET /api/market
│   │   ├── index.astro             # Main Cutting Room application
│   │   └── privacy-terms.astro     # YouTube API Services, Gemini & local storage disclosures
│   ├── scripts/                    # Modular client controllers (app, thumbnail-studio-ui, market-ui, privacy)
│   ├── styles/                     # Cutting-room color tokens (Paper/Ink/Pencil/Cobalt) & layout rules
│   └── middleware.ts               # Runtime CSP & API response security headers
├── tests/
│   ├── unit/                       # 12 Vitest suites (schemas, limits, title checks, errors, mocks)
│   └── e2e/                        # Playwright Chromium journeys & responsive light/dark checks
├── astro.config.mjs                # @astrojs/vercel in prod; @astrojs/node when E2E=1
└── vercel.json                     # Static & edge security headers
```

</details>

---

## Quick Start

Requires **Node.js `>= 22.23.4`**.

```bash
git clone https://github.com/SatyaPrakash252/Frame-Flow-AI.git
cd Frame-Flow-AI
npm install
cp .env.example .env
```

Add `GEMINI_API_KEY` (and optionally `YOUTUBE_API_KEY`) to `.env`, then run:

```bash
npm run dev        # Start local Astro dev server at http://localhost:4321
npm run verify     # Astro diagnostics + TypeScript strict check + Vitest unit suite
npm run build      # Production SSR build via @astrojs/vercel
```

### End-to-End Tests (Playwright)

Install Playwright's Chromium binary once before running the browser suite:

```bash
npx playwright install chromium
npm run test:e2e   # Builds E2E=1 @astrojs/node server & runs Playwright Chromium tests
```

---

## Environment Variables

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | **Yes** | — | Server-side Google Gemini API key |
| `GEMINI_MODEL` | No | `gemini-3.5-flash-lite` | Override the Gemini model ID |
| `YOUTUBE_API_KEY` | No | — | Enables **YouTube market** tab (`YouTube Data API v3`) |
| `STUDIO_KEY` | No | — | Optional shared studio passphrase checked in constant time |

### Model Choice

`gemini-3.5-flash-lite` is the default for **cost and latency on the free tier**: paired with `ThinkingLevel.MINIMAL`, it keeps structured JSON generation fast enough that both single-language calls, a possible corrective retry, and sequential side-by-side bilingual generation reliably finish within the `45`-second serverless deadline without burning free-tier rate limits. On a paid or higher-quota tier, overriding `GEMINI_MODEL` (for example to a newer `flash` or `pro` model) enables higher-capacity reasoning (`resolveThinkingLevel` switches `3.7+` models to `ThinkingLevel.LOW`) and richer stylistic nuance across Hindi, Hinglish, and Odia copy, at the trade-off of higher per-request latency and token cost.

> [!IMPORTANT]
> Never expose keys with `PUBLIC_` prefixes or commit `.env`. On Google Cloud, keep `YOUTUBE_API_KEY` free of HTTP-referrer restrictions when called from Vercel server functions (API restriction to **YouTube Data API v3** is recommended).

---

## Rate limiting

Both provider API routes ([`/api/generate`](src/pages/api/generate.ts) and [`/api/market`](src/pages/api/market.ts)) are public and work signed out when `STUDIO_KEY` is unset. Because serverless function memory does not provide shared cross-instance state, an in-app counter would not stop quota exhaustion. **Vercel Firewall rate limiting must be enabled on the `/api/*` routes in production**—with a recommended rule such as **10 requests per minute per IP** returning HTTP `429`—to protect your Gemini and YouTube API quotas (optionally paired with `STUDIO_KEY` for studio-only deployments).

---

## Deploy to Vercel

- **Production Project:** [frame-flow-ai-umber.vercel.app](https://frame-flow-ai-umber.vercel.app)
- **Framework Preset:** Astro (`@astrojs/vercel`, `maxDuration: 45` on serverless functions)

1. Push to GitHub and import [`SatyaPrakash252/Frame-Flow-AI`](https://github.com/SatyaPrakash252/Frame-Flow-AI) on [vercel.com/new](https://vercel.com/new).
2. Add `GEMINI_API_KEY` (and optionally `YOUTUBE_API_KEY` / `STUDIO_KEY`) as **Sensitive** environment variables in **Project Settings -> Environment Variables**.
3. Enable the **Vercel Firewall** rule described in [Rate limiting](#rate-limiting) (`10` requests per minute per IP on `/api/*`) before sharing the production URL publicly.
4. Confirm security headers and live legal disclosures at [`/privacy-terms`](https://frame-flow-ai-umber.vercel.app/privacy-terms).

---

## Operational Limits & Roadmap

- **Free-Tier AI Privacy** — Do not paste unreleased confidential lyrics or private studio scripts when running on free-tier Gemini API keys.
- **45s Generation Deadline** — Both initial generation and the single automatic corrective retry share a `45`-second budget (`4096` max output tokens).
- **YouTube Quota Conservation** — `search.list` consumes `100` quota units out of the standard `10,000`-unit daily cap (`100` calls/day). Queries run strictly on click and cache normalized responses for `6` hours.
- **Media & Tag Caps** — Request payloads stay under `1.6 MB`; cover art is resized client-side to `<= 1024 px` / `< 1 MB`; exported thumbnails target `1280×720` JPEG strictly `< 2 MB`; search tags enforce YouTube's weighted `500`-character count (`+2` chars per multi-word tag plus commas).

### What's Next (Planned Phase 4)

- **Shareable Release Pages (`/r/[slug]`)** — Static release sheets with album cover art, click-to-load `youtube-nocookie` player embeds, studio credits, streaming links, and OpenGraph social meta.
- **YouTube-to-Discord Release Bot** — Scheduled GitHub Action polling `channels.list` + `playlistItems.list` with duplicate suppression, `Retry-After` handling, and safe mention sanitization.
