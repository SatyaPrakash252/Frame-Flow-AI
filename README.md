# FrameFlow AI

A cutting-room tool for AI film and music studios. Turn a song, short film, or trailer brief into a YouTube Studio release package: 5 titles with distinct hooks (at most 70 characters), an 80-150 word description, 10-12 hashtags (3 strongest first), YouTube search tags within the 500-character weighted budget, and a thumbnail concept with overlay text of 5 words or fewer.

## What Phase 1 includes

- **The Slate (left column)** and **Contact Sheet (right column)** on desktop, stacked cleanly on mobile (`320px` and up) with a sticky Generate action bar.
- **Languages & Tones**: English, Hindi, Hinglish, and Odia across Cinematic, Emotional, Playful, and Mysterious tones, with self-hosted Anybody, Hanken Grotesk, Noto Sans Devanagari, and Noto Sans Oriya typography.
- **Grease-pencil take selection**: Choosing any title circles it in pencil gold (`#F2C200`), updates Copy chosen / Copy all, and saves the choice.
- **Safe server-only AI call**: `POST /api/generate` is the only place `@google/genai` is called, using structured JSON output (`gemini-3.5-flash-lite` by default), one automatic retry, a 45-second overall deadline, and item-level warnings/repairs after retry rather than discarding usable takes over minor count drift.
- **Access & Privacy**: Optional `STUDIO_KEY` protection (compared in constant time and shown in the UI when set), local session-safe take history drawer (`localStorage` with memory fallback, never storing `currentPackage` or keys), light/dark themes, and `Ctrl+Enter` / `Cmd+Enter` submit.

## Run locally

Requires Node.js `>= 22.23.4`.

```bash
npm install
cp .env.example .env
```

Add `GEMINI_API_KEY` to `.env`, then start development or run checks:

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
| `YOUTUBE_API_KEY` | No (Phase 3) | Reserved for YouTube Data API market lookups |

Never expose any secret via `PUBLIC_` variables or commit `.env`.

## Deploy (Vercel)

1. Push the repository to GitHub and import it at Vercel.
2. Add `GEMINI_API_KEY` (and optional `STUDIO_KEY` / `GEMINI_MODEL`) in Vercel Environment Variables.
3. In **Vercel > Firewall**, add a rate-limit rule on `/api/*` (around 10 requests per minute per IP).
4. Verify security headers on the deployed URL (`Content-Security-Policy` with `frame-ancestors 'none'` and no `'unsafe-inline'`/`'unsafe-eval'` scripts, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `X-Frame-Options: DENY`).

## Limits

- **Free-tier AI notice**: Do not enter unreleased lyrics, confidential scripts, or private material when running on free-tier Gemini keys.
- **45s timeout**: Requests share a 45-second overall deadline across initial generation and the single corrective retry (matching Vercel's 45s function `maxDuration`).
- **Tag budget**: Search tags are enforced against YouTube's weighted 500-character limit (sum of tag lengths + commas + 2 extra characters per tag containing a space).
- **Local storage**: History lives only in your browser (`frameflow.history.v1`) and automatically falls back to session memory if storage is blocked or full. No accounts or database exist.

## What is next

- **Phase 2**: Optional grounding copy + resized cover art (`<= 1024px`, `< 1 MB`), single-section regenerate/refine/undo, side-by-side second language, deterministic title checks, approximate desktop/mobile search previews, Studio footer with 5,000 UTF-8 byte & 60 hashtag counters, full history search/delete/clear/JSON import-export, and `.txt`/`.md` package export.
- **Phase 3**: Client-side 1280x720 JPG Thumbnail Studio (`< 2 MB`) and click-only 6-hour cached YouTube market research (`GET /api/market?q=`) with `/privacy-terms`.
- **Phase 4** (only if requested): `/r/[slug]` release pages and GitHub Actions Discord release bot.
