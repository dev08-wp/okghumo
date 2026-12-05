# Deploy a test copy on Vercel (free tools only)

Everything here runs on free tiers. Nothing is a real phone line, WhatsApp or payment: those stay simulated.

## 1. Get the free keys (each person signs up themselves; never paste keys in chat or commit them)

| What | Where | Env var |
|---|---|---|
| AI brain (free tier) | Google AI Studio → "Get API key" | `GEMINI_API_KEY` |
| Backup AI brain (free tier, optional) | console.groq.com → API keys | `GROQ_API_KEY`, and set `LLM_PROVIDER=groq` to use it |
| Voice (free plan, optional) | elevenlabs.io → Developers → API keys | `ELEVENLABS_API_KEY` |
| Voice to use | ElevenLabs Voice Library: pick a premade voice that sounds right for Indian callers and copy its ID | `ELEVENLABS_VOICE_ID` |

Without `ELEVENLABS_API_KEY` the call screen still works, using the browser's own speech (best in Chrome).

## 2. Import the repo

1. vercel.com → Add New → Project → import `dev08-wp/okghumo`. Framework is detected as Next.js; keep the defaults.
2. Before the first deploy, open **Environment Variables** and add:
   - `LLM_PROVIDER` = `gemini`, `GEMINI_API_KEY` = your key
   - `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID` (optional)
   - `SITE_PASSWORD` = a password for the team. The whole site and API then ask for it (any username). This also stops strangers using up the free AI and voice quota.
3. Deploy.

## 3. Add storage (so data survives between visits)

Vercel can't save files. Without Redis the app still runs but forgets everything every few minutes, and the owner screen shows a warning.

1. In the Vercel project → **Storage** (or Marketplace) → add **Upstash for Redis**, free plan, and connect it to this project.
2. It sets `KV_REST_API_URL` and `KV_REST_API_TOKEN` automatically; the app reads those.
3. Redeploy.

Listings the team edits on `/operator/listings` are saved in Redis on Vercel. On a laptop (`npm run dev`) they're written to `data/operators/*.json`, so commit those after the team agrees on values (and log it in `docs/DECISIONS.md`).

## 4. Check it

- `/` customer view: Call (tap the green button, agree, speak) and Chat.
- `/operator` owner screen: counts, "Needs you", slots, holds, customers.
- `/operator/listings` fill in the concept operator. **Until listings are filled, the desk will say "I don't know" to almost everything. That is correct behaviour, not a bug.**
- Run the test questions against the live site (paced for free limits):

```bash
BASE_URL=https://<your-app>.vercel.app SITE_PASSWORD=<password> npm run eval
```

## Free-tier limits to expect

- Gemini / Groq free tiers allow a limited number of requests per minute and per day. When hit, the customer sees "our assistant is busy, try again in a minute" (HTTP 429) instead of a made-up answer. The eval runner waits between cases (`DELAY_MS`, default 4000).
- ElevenLabs free plan has a monthly character limit. When used up, the call falls back to the browser voice and says so.
- Calls are tap-to-talk in the browser, not real phone calls. A real number (e.g. Exotel/Twilio) is a later, paid step.
