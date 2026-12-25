<div align="center">

# FrameFlow AI

**Cutting-room YouTube release workbench for AI film and music studios.**

Turn a song, short film, or trailer brief into ready-to-publish YouTube Studio metadata, browser-rendered `1280×720` thumbnails, and quota-safe YouTube market checks—in one distraction-free workspace.

[![Astro 7](https://img.shields.io/badge/Astro-7-17191C?style=flat-square&logo=astro&logoColor=F4F5F2)](https://astro.build)
[![TypeScript Strict](https://img.shields.io/badge/TypeScript-Strict-2233CC?style=flat-square&logo=typescript&logoColor=F4F5F2)](https://www.typescriptlang.org)
[![Vercel SSR](https://img.shields.io/badge/Deploy-Vercel-17191C?style=flat-square&logo=vercel&logoColor=F4F5F2)](https://vercel.com)

</div>

---

## Why FrameFlow AI

Uploading a release to YouTube Studio shouldn't require juggling four tabs, spreadsheets, and heavyweight image editors. FrameFlow AI keeps inputs on **The slate** and moves output into a three-tab studio workbench:

| Workspace | What it does |
| --- | --- |
| **Contact sheet** | Generates 5 distinct-hook titles (`<= 70` chars) with grease-pencil selection, `80–150` word descriptions, `10–12` hashtags (top 3 core tags anchored), `<= 500` weighted-char search tags, thumbnail framing copy, deterministic title checks, desktop/mobile approximate search previews, Studio footer counters, and `.txt` / `.md` exports. |
| **Thumbnail studio** | Runs 100% in the browser on an HTML5 `1280×720` Canvas. Drop a still image (or pull attached cover art and generated overlay text), adjust position on a `3×3` reticle, tune size, colours, outline, **Flip ink**, preview with toggleable YouTube **Safe guides** and a `168 px` feed check, and download a compressed `.jpg` strictly under `2 MB`. |
| **YouTube market** | Hidden unless `YOUTUBE_API_KEY` is configured. Runs **only on Search click** (or via **Check YouTube** from a chosen title), querying `search.list` + `videos.list` for up to 10 public videos with 6-hour caching and zero derived scores. |

> [!NOTE]
> Designed as a single-screen working tool—light & dark cutting-room palettes, self-hosted **Anybody**, **Hanken Grotesk**, **Noto Sans Devanagari**, and **Noto Sans Oriya** typography, and full keyboard usability down to `320 px` viewports.

---

## Key Capabilities

- **4 Studio Languages + Side-by-Side Mode** — Generate in **English**, **Hindi** (Devanagari), **Hinglish**, or **Odia** (`ଓଡ଼ିଆ`) across `Cinematic`, `Emotional`, `Playful`, and `Mysterious` tones, with an optional second language rendered column-by-column.
- **Script & Noun Fidelity** — Prompts enforce idiomatic native writing and meaning preservation across Indic scripts, backed by automated Unicode-script validation checks.
- **Multimodal Grounding** — Paste up to `4,000` characters of lyrics, script beats, or synopsis plus cover art resized in-browser (`<= 1024 px`, `< 1 MB`) and verified server-side by JPEG/PNG/WebP magic bytes.
- **Surgical Editing & Undo** — Regenerate any individual section (`titles`, `description`, `hashtags` preserving the top 3 core tags, `tags`, or `thumbnail`), apply quick refine presets or custom instructions, click any single hashtag/tag chip to copy, or step back with **Undo**.
- **Zero-Account Local History** — Versioned `localStorage` history (`frameflow.history.v1`, gracefully falling back to session memory if storage is blocked or full) with search, reopen, delete, two-step clear, and schema-validated JSON export/import.

---

## Architecture

```mermaid
flowchart LR
  UI["Browser UI (The Slate + 3-Tab Workbench)"] -->|POST /api/generate| GEN["Astro SSR Endpoint"]
  GEN -->|Zod + 45s deadline + 1 retry| GEM["Google Gemini API"]
  UI -->|GET /api/market?q=| MKT["Astro SSR Endpoint"]
  MKT -->|6h memory + CDN cache| YT["YouTube Data API v3"]
  UI -->|Client-only 2D Canvas| IMG["1280x720 JPG Export (< 2 MB)"]
  UI <-->|localStorage / fallback| HIST["History & Studio Footer"]
```

- **Strict Server Boundaries**: Gemini (`POST /api/generate`) and YouTube (`GET /api/market`) are called exclusively on the server against fixed upstream origins (`googleapis.com` / `@google/genai`). Never import secrets to client scripts.
- **Untrusted Data Handling**: User inputs, LLM JSON outputs, and YouTube responses are schema-validated via Zod, stripped of angle brackets where applicable, and rendered strictly with `textContent` (never `innerHTML` or `set:html`).
- **Hardened HTTP Headers**: Enforced in [`src/middleware.ts`](src/middleware.ts) and [`vercel.json`](vercel.json) (`Content-Security-Policy` with `frame-ancestors 'none'` and zero `'unsafe-inline'` scripts in production, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `X-Frame-Options: DENY`).

---

## Local Development

Requires **Node.js `>= 22.23.4`**.

```bash
git clone https://github.com/SatyaPrakash252/Frame-Flow-AI.git
cd Frame-Flow-AI
npm install
cp .env.example .env
```

Add `GEMINI_API_KEY` (and optionally `YOUTUBE_API_KEY`) to `.env`, then run:

```bash
npm run dev        # Start local Astro dev server (http://localhost:4321)
npm run verify     # astro check + tsc --noEmit + Vitest unit suite
npm run build      # Production build using @astrojs/vercel
npm run test:e2e   # Builds E2E=1 standalone @astrojs/node server & runs Playwright
```

<details>
<summary><strong>Project layout & adapter notes</strong></summary>

```text
src/
├── components/        # SlateForm, ContactSheet tabs, ThumbnailStudio, MarketPanel, HistoryDrawer
├── lib/               # Zod schemas, Gemini client, YouTube 6h cache, Canvas studio, history store, auth
├── pages/
│   ├── api/           # POST /api/generate & GET /api/market
│   ├── index.astro    # Main cutting-room app
│   └── privacy-terms.astro
├── scripts/           # Browser event controllers (no inline scripts)
└── styles/            # Paper/ink tokens and responsive layout rules
```

Production builds target **Vercel Serverless** (`@astrojs/vercel`, `maxDuration: 45`). During E2E tests (`E2E=1`), [`astro.config.mjs`](astro.config.mjs) automatically switches to `@astrojs/node` (`standalone`) so Playwright executes against `dist/server/entry.mjs`. During local `npm run dev`, [`src/lib/env.ts`](src/lib/env.ts) populates `process.env` from `.env` cleanly without inlining secrets into bundles.

</details>

---

## Environment Variables

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | **Yes** | — | Server-only Google Gemini API key |
| `GEMINI_MODEL` | No | `gemini-3.5-flash-lite` | Override Gemini model ID |
| `YOUTUBE_API_KEY` | No | — | Server-only YouTube Data API v3 key (hides Market tab if unset) |
| `STUDIO_KEY` | No | — | Enables constant-time `x-studio-key` access gate across APIs |

> [!IMPORTANT]
> Never expose keys via `PUBLIC_` variables or commit `.env`. Wait until **YouTube Data API v3** is enabled on your Google Cloud project and not restricted by HTTP referrers before setting `YOUTUBE_API_KEY`.

---

## Deploy to Vercel

1. **Push your latest commits** to GitHub (`git push origin main`).
2. **Import the repository** at [vercel.com/new](https://vercel.com/new) (Astro is detected automatically; keep build command `npm run build`).
3. **Configure Environment Variables** in **Project Settings > Environment Variables**:
   - `GEMINI_API_KEY` (required)
   - `YOUTUBE_API_KEY` (optional—needed for the **YouTube market** tab)
   - `STUDIO_KEY` (recommended if the URL is public, to protect API quotas)
4. **Add Firewall Rate Limiting**: In **Vercel > Firewall**, create a rate-limit rule on `/api/*` (for example, `10` requests per minute per IP).
5. **Deploy & Verify Headers**: Confirm the live deployment returns `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and `X-Frame-Options: DENY`, and verify [`/privacy-terms`](src/pages/privacy-terms.astro) links cleanly to the YouTube Terms of Service and Google Privacy Policy.

---

## Operational Limits

- **Free-Tier AI Privacy**: Avoid pasting unreleased confidential lyrics or private scripts when using free-tier Gemini keys.
- **45s Generation Budget**: Both the initial generation and single corrective retry share a `45`-second deadline (`maxDuration: 45`).
- **Payload & Media Caps**: API requests are capped at `1.6 MB`; uploaded cover art is resized in-browser (`<= 1024 px`, `< 1 MB`); exported thumbnails stay strictly below `2 MB` (`1280×720` JPEG).
- **YouTube Quota Protection**: `search.list` consumes `100` quota units out of YouTube's default `10,000`-unit/day project limit (`100` searches/day). Lookups execute strictly on click and cache normalized queries for `6` hours.
- **Browser Storage**: History and Studio Footer live solely in your browser and fall back to memory if storage is blocked or full.
