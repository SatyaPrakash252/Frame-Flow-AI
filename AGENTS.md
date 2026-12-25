# FrameFlow AI: project rules

A tool an AI film and music studio would use daily: turn a song or film into a ready-to-publish YouTube package. Everything shipped must really work, be secure, run on free tiers and look designed by a person.

## Git (automatic)
- After every small task that passes its checks: `git add -A`, commit with a Conventional Commit message (feat:, fix:, test:, docs:, style:, chore:), then `git push` if `origin` exists. Do this without being asked.
- One logical change per commit. Never commit broken code.
- Never force push, rewrite history, use --no-verify, or edit .githooks to get a commit through. If the hook blocks, fix the cause.
- In tests, build fake keys by joining strings so the secret scan stays strict.

## Stack
- Astro (latest stable) + TypeScript strict + @astrojs/vercel. Plain CSS with custom properties. No Tailwind, UI kit, database or accounts.
- Zod on every input and output. Vitest for units, Playwright for one end-to-end path.
- `npm run verify` = type check + unit tests. It must exist from the first commit.
- Read current official docs before using any API or package. Add a dependency only if needed and confirm it is real and maintained.

## Real, not fake
- No mock data in the product, dead buttons, TODOs, "coming soon", invented scores or testimonials.
- A feature whose key is missing is hidden or says plainly why.
- Never claim something works without running it. Say what you could not verify.

## Security
- Secrets only in server env vars or Actions secrets. Never in client code, PUBLIC_ variables, logs, commits or chat.
- Server validates method, content type, body size, lengths, enums and image type.
- User text, model output and YouTube data are untrusted: render with textContent, never innerHTML or set:html.
- Fixed outbound hosts only. External links https with rel="noopener noreferrer".
- Short generic error messages. No stack traces or upstream bodies to the client.
- CSP (no unsafe-inline/unsafe-eval scripts), nosniff, Referrer-Policy, Permissions-Policy, frame-ancestors 'none'. No wildcard CORS.

## Design: a cutting room
- Contact sheets, takes, grease-pencil marks. A working tool, not a landing page: the app is the first screen.
- Light: paper #F4F5F2, ink #17191C, blue #2233CC (actions only), pencil #F2C200 (chosen take only). Dark: paper #15171B, ink #EDEEEA, blue #8C9BFF, same pencil. Contrast 4.5:1 minimum.
- Type: Anybody (display) + Hanken Grotesk (body), self-hosted, with Noto Sans Devanagari and Noto Sans Oriya.
- 8px spacing scale, left aligned, thin frame rules, little or no shadow.
- Banned: gradients, glass, glows, emoji icons, identical feature cards, centred hero, pill badges, ALL-CAPS eyebrows, decorative numbering, scroll fade-ins, filler copy.
- Signature: choosing a title draws a hand-drawn pencil circle around it. Everything else stays quiet. Motion 150-250ms, only in response to an action, respects reduced motion.
- Every view has empty, loading, error and success states. 320px and up. Keyboard usable, visible focus, real labels, live announcements.
