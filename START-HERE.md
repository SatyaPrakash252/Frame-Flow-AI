# Start here
1. Create an empty PUBLIC repo on GitHub (no README).
2. Unzip this kit into a new folder. In that folder run:
   git init
   git config core.hooksPath .githooks
   chmod +x .githooks/pre-commit      (Mac or Linux only)
   git add -A
   git commit -m "chore: project rules"
   git branch -M main
   git remote add origin <your repo URL>
   git push -u origin main
3. Antigravity: add the folder as a project. Permissions: Request Review.
   Allow: command(git add), command(git commit), command(git push)
   Deny: command(git push --force), command(git push -f)
4. Paste MASTER-PROMPT.md. Read the plan.
5. Reply with:
   /goal Approved. Complete Phases 1, 2 and 3 in order, meeting the definition of done for each and committing as you go. Stop only if you need a key or account action from me.
6. As soon as Phase 1 is pushed, import the repo at vercel.com and add GEMINI_API_KEY (and YOUTUBE_API_KEY). Each push then redeploys.
7. Vercel > Firewall: rate limit /api/* (about 10 requests a minute per IP).
8. Never paste keys into the chat. Put them in .env for local runs.
