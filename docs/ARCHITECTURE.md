# Architecture

```
 Customer (chat / voice in browser)
        │  text  (voice: speech-to-text in browser or provider → text)
        ▼
 POST /api/chat  { operatorId, customerId, messages }
        │
        ├─ load operator KB  (data/operators/<id>.json)
        ├─ load customer memory (store)
        ▼
 Agent loop (src/lib/ai/agent.ts), Claude with tools:
   list_activities · get_activity · check_eligibility · check_availability
   create_hold · get_policy · search_faq · update_customer_memory
   log_open_question · request_human
        │
        ▼
 Grounding check (src/lib/ai/grounding.ts)
   numbers in the reply ⊆ numbers in tool results + customer messages
   banned words → blocked → safe fallback reply + flagged for the owner
        │
        ▼
 reply text  (voice: text-to-speech)
        +  enquiry log (store) → Operator screen /operator
```

## Screens
| URL | Who | What |
|---|---|---|
| `/` | Customer (demo) | Chat or typed "call" [SIMULATED], plus the customer's WhatsApp [SIMULATED] panel |
| `/operator` | Owner | Today: counts, funnel, **Needs you now** (callbacks, AI-didn't-know questions, expiring holds, reschedule drafts), live slots (+ Bucketlistt booking [SIMULATED], cancel slot), holds, customers (memory history, conversation with "answered from" sources, WhatsApp) |
| `/operator/listings` | Owner | Listing form (pick lists, "Not decided", safety rules, day-by-day trip plan, media links), slots/departures, offers with conditions, AI desk settings, policies, **Ask the AI** preview |

## API
| Route | What |
|---|---|
| `POST /api/chat` | `{operatorId, customerId, channel, messages, preview?}` → `{reply, sources, flagged, tools}` |
| `GET /api/dashboard?operatorId=` | Everything the owner screen shows |
| `GET/PUT /api/listing` | Read KB + conflicts + undecided fields / save one part (blocked with 409 on conflicts) |
| `POST /api/operator/action` | confirm/release hold, external booking [SIM], cancel slot, send draft, answer question (customer_only / teach + expiry), assign/close follow-up |

## Folders

| Path | What | Owner |
|---|---|---|
| `data/operators/*.json` | Operator knowledge base (two CONCEPT operators: day activity + multi-day trip) | Member 4 |
| `src/lib/kb/` | KB schema (zod), load/save, **conflict check** | Devraj (types shared, announce changes) |
| `src/lib/rules/` | Deterministic eligibility + offer rules | Devraj |
| `src/lib/ai/` | Prompt, tools, agent loop, grounding, answer sources | Devraj |
| `src/lib/store/` | Customers, enquiries, holds (expiry), questions inbox, follow-ups, outbox, slot changes, funnel | Friend |
| `src/app/api/` | Route handlers (server only, keys live here) | Friend (chat route: Devraj) |
| `src/app/` pages | `/`, `/operator`, `/operator/listings` | Friend + Member 5 |
| `evals/` | Adversarial test cases | Member 3 |
| `tests/` | Unit tests (`npm test`) | Whoever writes the code |

## Data model (runtime store)

- **Customer**: profile `{activity_id, date, group_size, members[{age, weight_kg}], language}` + `history[{field, from, to, at}]`. **Stage** is computed: enquiry → qualified → held → confirmed → done / cancelled / lost.
- **Enquiry**: per customer, `channel (chat|voice)`, turns with `sources` ("answered from") and `flagged` (blocked replies).
- **Hold**: `seats, status (held|confirmed|released|slot_cancelled), expiresAt`. Expired = computed. Only the owner confirms (deposit paid [SIM]).
- **OpenQuestion**: `answer, mode (customer_only|teach), expiresAt`. Only `teach` answers (not expired) reach the AI.
- **FollowUp**: `kind (handover|callback|blocked_reply), urgency, owner, status`.
- **OutboxMessage** [SIMULATED WhatsApp]: `status (draft|sent)`. Reschedule messages start as drafts.
- **SlotChange**: `cancelled, cancelReason, externalSeats`. One seat count = KB capacity − KB booked − external − active holds.

Env for tests/smoke runs: `STORE_FILE` (runtime store path), `KB_DIR` (operators folder).

Missed call → WhatsApp (simulated): `missed_call` action logs the call and sends the first message (`store.logMissedCall`); `/api/whatsapp` returns the chat thread (desk turns on channel `whatsapp` + owner messages); `/api/chat` with `channel: "whatsapp"` answers. In the agent, `src/lib/ai/faq.ts` answers approved FAQs word for word before any model call (strict match; personal/numeric questions always go to the model and rules).

Storage (`src/lib/storage.ts`): Upstash Redis when its env vars are set (Vercel), JSON files locally, `/tmp` on Vercel without Redis (not persistent; the owner screen warns). `src/proxy.ts` asks for `SITE_PASSWORD` on every route when it's set. Voice: `/api/voice` (which engine), `/api/voice/stt` (ElevenLabs Scribe), `/api/voice/tts` (ElevenLabs TTS); the call UI is `src/components/CallPanel.tsx`.

## Secrets
- All keys (`GEMINI_API_KEY`, `GROQ_API_KEY`, `ANTHROPIC_API_KEY`, `ELEVENLABS_API_KEY`, Redis tokens) only in `.env.local` / Vercel env; full list in `.env.example`. Never in `src/app/**/page.tsx` or any `"use client"` file.
- Check before every deploy: `grep -rn "sk-ant" src/ public/` → must be empty.
