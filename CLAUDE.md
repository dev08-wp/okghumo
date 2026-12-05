@AGENTS.md

# Project: Saturday Rush: trustworthy AI front desk for adventure operators

Read `docs/PLAN.md` and `docs/GUARDRAILS.md` before changing anything the assistant says or decides.

## Non-negotiables (for humans and for Claude)
1. **Never invent operator data.** Don't fill `data/operators/*.json` with guesses, examples or "realistic" values. Unknown = `null`. Only the team adds facts (logged in `docs/DECISIONS.md`).
2. **Never invent research.** `docs/BUSINESS_CASE.md` and `docs/INTERVIEWS.md` hold only what the team found. Leave `TODO`/`UNKNOWN` otherwise.
3. Eligibility is decided in `src/lib/rules/eligibility.ts`, never by the model or by prompt text alone.
4. The model gets operator facts only through tools in `src/lib/ai/tools.ts`.
5. No API keys in client code (`"use client"` files, `public/`). Server routes only.
6. No real phone numbers, real people's data, or payments.
7. Every bug the AI makes → add a case to `evals/cases.json` (and a unit test if it's in rules/grounding code).

## Who owns what (two Claude Code sessions work in parallel)
- **Devraj's Claude Code:** `src/lib/ai/**`, `src/lib/rules/**`, `src/app/api/chat/**`, `tests/**`
- **Friend's Claude Code:** `src/app/**` (pages, other API routes), `src/components/**`, `src/lib/store/**`
- Shared, announce before changing: `src/lib/kb/types.ts`, `package.json`
- Work on a branch (`devraj/...`, `friend/...`), small PRs into `main`, pull often.

## Commands
- `npm run dev`: http://localhost:3000 (customer view), /operator (owner screen), /operator/listings (listing form)
- `npm test`: unit tests (rules, conflicts, offers, grounding, store: holds/funnel/inbox)
- `npm run typecheck`, `npm run lint`
- `npm run eval`: grades `evals/cases.json` against a running app (`BASE_URL`, `SITE_PASSWORD`, `DELAY_MS`)
- Deploy: `docs/DEPLOY.md`. Voice: `/api/voice/*` (ElevenLabs if `ELEVENLABS_API_KEY`, else browser speech)

## LLM
- Provider from `LLM_PROVIDER`: `gemini` (default, free), `groq` (free) or `claude` (paid). Code in `src/lib/ai/llm/`; the agent loop is provider-neutral.
- Claude: SDK `@anthropic-ai/sdk`, model from `CLAUDE_MODEL` (default `claude-opus-5-5`), effort from `CLAUDE_EFFORT` (default `low`).
- Opus 5.5: no forced `tool_choice`, no thinking disable; tools use `strict: true`.
