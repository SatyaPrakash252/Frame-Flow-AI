# FrameFlow AI

A cutting-room tool for AI film and music studios. Turn a song, short film, or trailer brief into a YouTube Studio release package: 5 titles with distinct hooks (at most 70 characters), an 80-150 word description, 10-12 hashtags (3 strongest first), YouTube search tags within the 500-character weighted budget, and a thumbnail concept with overlay text of 5 words or fewer.

## What is live (Phases 1, 2 & 3)

- **The Slate & 3-Tab Cutting-Room Workbench**: Two-column desktop layout (`320px+` stacked mobile with sticky Generate bar), light and dark cutting-room themes, borderless keyboard-navigable workspace tabs (`Contact sheet`, `Thumbnail studio`, `YouTube market`), one-click starter briefs, and self-hosted Anybody, Hanken Grotesk, Noto Sans Devanagari, and Noto Sans Oriya typography.
- **Languages & Side-by-Side Mode**: English, Hindi, Hinglish, and Odia across Cinematic, Emotional, Playful, and Mysterious tones, with native-script enforcement and an optional second language rendered side by side.
- **Grounding**: Optional paste of lyrics, script, or synopsis (up to 4,000 characters) plus optional cover art resized in-browser (`<= 1024px` max edge, `< 1 MB`) and verified server-side by magic bytes and decoded size.
- **Regenerate, Refine, Quick Presets & Undo**: Regenerate any single section (`titles`, `description`, `hashtags` preserving the top 3 core tags, `tags`, `thumbnail`), apply quick refine presets or custom instructions, click any single hashtag or tag chip to copy it, and step back with **Undo**.
- **Deterministic Title Check**: Score-free, code-computed checks per title for `70` visible / `100` YouTube limit, `<` or `>`, shouting caps, and repeated words.
- **Approximate Search Preview & Studio Footer**: Desktop and mobile width search previews (explicitly labelled as approximate, with no YouTube logo), saved local credits & links footer appended to descriptions/exports, and live counters against `5000` UTF-8 bytes and `60` total hashtags.
- **History & Package Exports**: Versioned `localStorage` history (`frameflow.history.v1`, falling back to session memory if blocked or full) with search, reopen, delete, two-step clear all, validated JSON export/import, plus `.txt` and `.md` package exports. Never stores `currentPackage`, cover art images, or keys.
- **Server-only AI & Auth**: `POST /api/generate` is the sole `@google/genai` call site, defaulting to `gemini-3.5-flash-lite` (override with `GEMINI_MODEL`), using structured JSON output, one automatic retry, a 45-second overall deadline (`maxDuration: 45`), item-level repair/warnings, and optional constant-time `STUDIO_KEY` enforcement.
- **Browser Thumbnail Studio**: Client-only 1280×720 Canvas composer accepting drag-and-drop or uploaded JPEG/PNG/WebP images (plus attached cover art or generated overlay text), `3×3` framing position grid, adjustable size, colour presets & picker, outline weight & colour, **Flip ink**, preview-only YouTube **Safe guides**, a `168 px` small feed preview, and iterative JPEG export guaranteed under 2 MB.
- **YouTube Market Research (`GET /api/market?q=`)**: Click-only lookup combining YouTube `search.list` (`part=snippet`, `type=video`, `maxResults=10`) and `videos.list` (`part=snippet,statistics`)—plus a one-click **Check YouTube** handoff from the chosen title—showing up to 10 public videos (title, channel, views, publish date, watch link) with no derived scores, attributed as YouTube data, cached for 6 hours (`21,600s`) across memory/browser/CDN, hidden completely when `YOUTUBE_API_KEY` is missing, and accompanied by [/privacy-terms](/privacy-terms) linking the YouTube Terms of Service and Google Privacy Policy.

## Run locally

Requires Node.js `>= 22.23.4`.

```bash
npm install
cp .env.example .env
```

Add `GEMINI_API_KEY` to `.env`, then run:

```bash
npm run dev        # local Astro dev server
npm run verify     # astro check + tsc --noEmit + vitest run
npm run build      # production build using @astrojs/vercel
npm run test:e2e   # builds E2E=1 standalone Node server and runs Playwright
```

Note: `@astrojs/vercel` builds for Vercel serverless functions (`maxDuration: 45`). When `E2E=1` is set, [astro.config.mjs](file:///d:/FrameFlowAi/astro.config.mjs) switches to `@astrojs/node` (`mode: 'standalone'`) and Playwright tests run against `dist/server/entry.mjs`.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | Yes (for live AI) | Server-only Google Gemini API key |
| `GEMINI_MODEL` | No | Overrides default `gemini-3.5-flash-lite` |
| `STUDIO_KEY` | No | Enables constant-time `x-studio-key` check and renders the Studio key input |
| `YOUTUBE_API_KEY` | No (hides market panel if missing) | Server-only YouTube Data API v3 key for click-only `GET /api/market` |

Never expose secrets via `PUBLIC_` variables or commit `.env`.

## Deploy (Vercel)

1. Push the repository to GitHub and import it at Vercel.
2. Add `GEMINI_API_KEY` and `YOUTUBE_API_KEY` (and optional `STUDIO_KEY` / `GEMINI_MODEL`) in Vercel Environment Variables. Note that local `npm run dev` reads [`.env`](file:///d:/FrameFlowAi/.env) automatically via [src/lib/env.ts](file:///d:/FrameFlowAi/src/lib/env.ts) without baking secrets into builds.
3. In **Vercel > Firewall**, add a rate-limit rule on `/api/*` (around 10 requests per minute per IP).
4. Verify security headers on the deployed URL (`Content-Security-Policy` with `frame-ancestors 'none'` and no `'unsafe-inline'`/`'unsafe-eval'` scripts, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `X-Frame-Options: DENY`).

## Limits

- **Free-tier AI notice**: Do not enter unreleased lyrics, confidential scripts, or private material when running on free-tier Gemini keys.
- **45s timeout**: Requests share a 45-second overall deadline across initial generation and the single corrective retry (matching Vercel's 45s function `maxDuration`).
- **Payload & cover art**: Request JSON is capped at `1.6 MB`; uploaded cover art is resized in-browser (`<= 1024px`, `< 1 MB`) and validated for JPEG/PNG/WebP magic bytes on the server.
- **Tag & description budgets**: Search tags stay within YouTube's weighted 500-character limit (sum of tag lengths + commas + 2 extra characters per tag containing a space); Studio Footer counters track UTF-8 bytes against 5,000 and total hashtags against 60.
- **Local storage**: History and Studio Footer live only in your browser and fall back to session memory when storage is blocked or full.
- **YouTube quota & market caching**: `search.list` costs 100 units against YouTube's default 10,000-unit/day project limit (100 searches/day), so market lookups run strictly on Search click and cache normalized queries for 6 hours.

## What is next

- **Phase 4** (only if requested): `/r/[slug]` release pages and GitHub Actions Discord release bot.
