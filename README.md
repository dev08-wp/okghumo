# Saturday Rush: an AI front desk an operator can trust

Built for **The Next Bet × Bucketlistt** problem statement: *Should OkGhumo's next product be an AI that handles enquiries for adventure operators?*

An assistant (chat + voice, Hinglish) that answers enquiries **only from the operator's own data**, says a clear **no** when rules say no, says **"I don't know"** instead of guessing, remembers every customer, and shows the owner the whole Saturday on one screen at 8 pm.

> All operators, slots and customers in this repo are **made up (CONCEPT)**, per the ground rules.

## Start here
| Doc | What |
|---|---|
| [docs/PLAN.md](docs/PLAN.md) | The 48-hour plan, roles, timeline, demo script |
| [docs/PRODUCT.md](docs/PRODUCT.md) | Product spec: owner journey, screens, loopholes closed |
| [docs/RESEARCH.md](docs/RESEARCH.md) | What OkGhumo & Bucketlistt do today |
| [docs/GUARDRAILS.md](docs/GUARDRAILS.md) | How the AI stays honest (read this!) |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System design, folders, data model |
| [docs/BUSINESS_CASE.md](docs/BUSINESS_CASE.md) | Who pays, how much, first 20 operators, risk |
| [docs/INTERVIEWS.md](docs/INTERVIEWS.md) | Real business interviews (≥2) |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Decisions log |
| [data/README.md](data/README.md) | How to fill the operator knowledge base |

## Run it
```bash
npm install
cp .env.example .env.local   # then add a free GEMINI_API_KEY (see docs/DEPLOY.md)
npm run dev                  # http://localhost:3000  and  /operator
npm test
npm run eval                 # test questions against the running app
```

Deploying a test copy on Vercel: [docs/DEPLOY.md](docs/DEPLOY.md). How the team tests it: [docs/TESTING.md](docs/TESTING.md). Real missed calls on an Android phone → WhatsApp: [docs/PHONE_SETUP.md](docs/PHONE_SETUP.md).

## Team workflow
- `main` is always demo-able. Work on branches, open small PRs.
- Bugs where the AI says something wrong → GitHub issue with label `hallucination`, `wrong-yes` or `wrong-no`, plus a new case in `evals/cases.json`.
