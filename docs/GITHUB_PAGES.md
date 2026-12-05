# Demo website on GitHub Pages

`npm run build:pages` builds a version of the app that runs entirely in the visitor's browser
(`out/`). `.github/workflows/pages.yml` builds and publishes it on every push to `main`.

- Same screens and the same desk code (FAQ, 1/2/0 menu, tickets, owner approval, Nobody left behind).
- The app's `/api/*` calls are answered inside the browser (`src/components/StaticDemo.static.tsx`),
  data is saved in the browser (localStorage). "Reset demo" in the top bar clears it.
- No AI (an AI key can't be put in a public page): questions the FAQ and menu can't answer go to the
  owner's Needs you list. No real phone: everything is simulated, as in the normal app.
- Listings come from `data/operators/*.json` as committed (`src/lib/kb/seeds.ts`).

One-time setup: GitHub repo → Settings → Pages → Source: **GitHub Actions**. Free only for public repos.
The site appears at `https://<user>.github.io/<repo>/`.

For a real phone without any server, see `npm run phone-rules` → `docs/PHONE_ONLY.md`.
