# The Saturday Rush: 48-hour build plan

> Problem statement: The Next Bet × Bucketlistt. Should OkGhumo's next product be an AI that handles enquiries for adventure operators? Build it, and convince them an operator would pay for it.
>
> **How we win:** our assistant survives a question nobody planned for, it solves a real operator problem, an operator would pay for it (and we can say how much and why), and AI sits only where it's safe.

---

> **Product spec (screens, owner journey, loopholes): [PRODUCT.md](PRODUCT.md).** What OkGhumo/Bucketlistt do today: [RESEARCH.md](RESEARCH.md).

## 1. What we are building (one sentence)

**OkGhumo AI Desk: a module inside OkGhumo, a front desk that never says something it can't back up.** It's an AI that answers an adventure operator's calls and WhatsApp/chat enquiries, using only that operator's own activities, slots and rules. It says a clear "no" when a rule says no. It remembers every customer. At 8 pm the owner sees the whole Saturday on one screen.

### Who it's for: the OWNER (decision made, see §7)
The owner is the one who pays, sees the 20 missed calls at 8 pm, and loses bookings. The desk staff benefit, but the owner is our buyer and our user for the operator screen.

### Our edge (what judges will test)
"An AI that talks is easy to demo. One a business can trust is the hard part."
So our #1 feature is **trust**, not chattiness:

| Principle | How we enforce it (in code, not just in the prompt) |
|---|---|
| Never invent facts | The LLM has no facts of its own. Every price, slot, rule and policy comes from a **tool call** into the operator's knowledge base. A **grounding check** blocks any reply with a number that no tool returned. |
| Say "no" correctly | Age, weight and health rules are decided by a **deterministic rules engine** (`src/lib/rules/eligibility.ts`). The LLM only words the answer kindly. A 14-year-old asking for bungee gets a clear no, and a real alternative if one exists. |
| Blank stays blank | If the operator hasn't filled a field, it's `null`. `null` means **"I don't know"**, never "probably fine". The AI says "I'm not sure, I've asked the owner, they'll get back to you" and logs an **open question**. |
| Never promise what isn't there | The AI can only place a **hold** after an atomic seat check. It never says "confirmed". The owner confirms. |
| Safety → human | Medical conditions, injuries, pregnancy, accidents and complaints always go to a human. The AI doesn't answer them. |
| Unknown → new answer | Unanswered questions show up on the operator screen. Once the owner answers and approves, the answer joins the FAQ. *(bonus point)* |

---

## 2. Scope: what "done" means

The problem statement asks for 3 things. These are **P0**. Nothing else matters until they work.

| # | Must have (P0) | Done means |
|---|---|---|
| 1 | **Assistant (chat first, then voice)** | Never promises what isn't available. Says no correctly. |
| 2 | **Customer memory** | The second chat doesn't start from zero. If they change their mind (6 → 9 people), memory updates and keeps the history. |
| 3 | **Operator screen** (phone-first) | Every enquiry, what was promised, what's still open, who follows up. The whole Saturday on one screen at 8 pm: Needs-you-now, funnel (Enquiry → Held → Confirmed → Done / Cancelled / Lost), questions inbox, callbacks, source of every AI answer. |
| 4 | **Listing form** (our addition) | Pick-list first, type if missing. Safety fields can't be skipped silently. Conflict check blocks contradictory fields. "Ask the AI" preview shows the answer + which field it used. |
| 5 | **Questions inbox** (our addition) | Owner replies "to this customer only" or "reply + teach the AI" (optional expiry). AI groups repeated questions and suggests FAQs; nothing is learned without approval. |

### Bonus (P1, pick in this order)
1. **Says no correctly: age, weight, safety rules** ← core of our pitch, basically P0 for us
2. **Works by voice, in Hinglish** ← the "takes calls" story. Natural pauses, Indian accent.
3. **Handles a group as a group** (one booking, 9 people, each person's eligibility checked)
4. **Reschedules everyone when a slot is cancelled** (3 pm river rise → one click → drafts a message to every affected customer with real open alternatives)
5. **Turns unanswered questions into new answers once the operator approves**
6. Works for more than one operator (it's mostly free with our data design: one JSON per operator)

### P2 (only if P0+P1 are solid)
- **Draft follow-up email / WhatsApp text** for the owner to send (AI drafts, human sends; never auto-sent)
- Paste-to-fill: paste an old listing → AI drafts the form, owner confirms each field
- Callback list: "missed call at 7 am → AI called back / AI messaged → status"
- Real phone line, WhatsApp API, live OkGhumo/Bucketlistt sync: **concept only**. Demo uses [SIMULATED] call, WhatsApp thread, and "Bucketlistt booking arrives" button (see PRODUCT.md §5).

### Explicitly NOT doing
- Taking payments (rules forbid it; OkGhumo already does it)
- Real phone numbers or real customer data
- Medical / safety advice of any kind

---

## 3. The team: 5 people, 2 Claude Codes

| # | Who | Role | Owns | Claude Code? |
|---|---|---|---|---|
| 1 | **Devraj** | **AI lead (the brain)** | Agent loop, tools, system prompt, rules engine, grounding check, memory extraction. Final call on anything the AI says. | ✅ Claude Code #1 |
| 2 | **Friend** | **Full-stack lead** | Next.js app, database, chat UI, **operator screen**, deploy (Vercel), API routes, auth for the operator page. | ✅ Claude Code #2 |
| 3 | Member 3 | **Voice + QA lead** | Voice pipeline (speech-to-text → our `/api/chat` → text-to-speech), Hinglish testing, consent banner, latency. Runs the **eval / red-team suite** and breaks the AI on purpose every few hours. | Uses Claude chat; pairs with #1 for code |
| 4 | Member 4 | **Research + data owner** | Talks to **≥2 real businesses** (gym, salon, turf, rafting, tour desk). Fills `data/operators/*.json` for our **made-up (CONCEPT) operators**: a day-activity operator (main demo) and a multi-day trip operator (2nd). Writes the **business case** (pricing, first 20 operators, risk). Checks bucketlistt.com and okghumo.in. | No |
| 5 | Member 5 | **Pitch + design + reel** | Operator screen design (with #2), demo script, slides, the **30–45 s reel** tagging @bucketlistt (an adventure reel for customers, not a product demo). Records the final demo video. | No |

**Rule for both Claude Codes:** each works on its own folders (see `CLAUDE.md`), on its own branch, and opens small PRs into `main`. Devraj owns `src/lib/ai/**` and `src/lib/rules/**`. Friend owns `src/app/**`, `src/components/**` and `src/lib/store/**`. Shared types live in `src/lib/kb/types.ts`. Change it only with a heads-up in the group chat.

---

## 4. The 48-hour timeline

Hours are counted from kickoff (H0). Sleep in shifts: nobody codes 48 h straight. A tired builder makes a hallucinating bot.

### Block A: H0 → H4: Foundations
| Who | Task | Output |
|---|---|---|
| All | 30-min kickoff: read this plan, agree on the CONCEPT operator (name, activities) | Decisions in `docs/DECISIONS.md` |
| Devraj | Run the app, wire Claude API key, get `/api/chat` answering from the KB with tools | Chat answers "what activities do you have?" from JSON only |
| Friend | DB choice (Supabase recommended), move store from JSON file → DB, deploy skeleton to Vercel | Live URL |
| M3 | Write 30+ adversarial test questions into `evals/cases.json` (see §6). Try 2 voice options in the browser. | Eval list v1; voice choice |
| M4 | Book 2 interviews **today**. Fill the operator JSON (activities, rules, slots). **Leave unknowns as `null`**. | `data/operators/*.json` v1 |
| M5 | Sketch the operator screen (paper/Figma). Start planning the reel location/shots. | Wireframe |

### Block B: H4 → H16: P0 working end-to-end
- Devraj: rules engine for all activities, `check_availability`, `create_hold`, memory read/write, open-question logging, grounding check. Run evals every 2 hours.
- Friend: chat UI (customer side), **operator screen**: enquiries list, holds ("promised"), open questions, follow-ups with owner + status. Customer profile drawer showing memory and change history.
- M3: run evals + manual red-team after every merge, file bugs as GitHub issues labelled `hallucination` / `wrong-no` / `wrong-yes`.
- M4: interview #1 and #2 done; notes in `docs/INTERVIEWS.md` (real quotes, no invented ones).
- M5: operator screen visual polish with Friend; demo script draft.

**🚩 Checkpoint H16:** the full Saturday works in chat: 7 am enquiry → 11 am "14-year-old bungee" → clear no + alternative → 1 pm "6 becomes 9" → memory updated → 8 pm operator screen shows everything.

### Block C: H16 → H32: Voice + bonuses
- M3 + Devraj: voice in Hinglish (§5 voice). Natural pauses, short sentences, filler while tools run ("ek second, check kar raha hoon").
- Devraj: group-as-group, "convince within the rules" (suggest real alternatives, real seats left, no fake urgency).
- Friend: **slot cancelled → reschedule all** button. **Approve answer → FAQ** flow. Second operator (copy JSON).
- M4: business case draft (numbers only from interviews + public info, with sources).
- M5: slides v1, shoot reel.

**🚩 Checkpoint H32:** someone outside the team tests it with questions we didn't plan. Log every failure. Fix the top 5.

### Block D: H32 → H44: Harden, don't add
- **Feature freeze at H36.** After that, only fixes.
- Everyone: break it. Every bug becomes an eval case so it can't come back.
- Friend: deploy prod, seed demo data, make sure no API key is in the front end (`grep -r "sk-ant" src/` must be empty).
- M5 + M4: final deck: problem → live demo → trust design → business case → first 20 operators → risks.

### Block E: H44 → H48: Ship
- Record a backup demo video (in case live Wi-Fi dies).
- Reel posted, tagging @bucketlistt.
- Rehearse the pitch twice. Submit.

---

## 5. Tech stack (decided, keep it boring)

| Layer | Choice | Why |
|---|---|---|
| App | **Next.js (App Router) + TypeScript + Tailwind** | One repo, one deploy. API routes keep keys server-side. |
| LLM | **Claude via `@anthropic-ai/sdk`**, model set by `CLAUDE_MODEL` env (default `claude-opus-5-5`, effort `low` for speed). Server-side refusal fallback is on. | Strong at tool use and following rules |
| Data | `data/operators/*.json` = operator knowledge base (git-tracked, reviewed). Runtime data (customers, enquiries, holds) → JSON file locally, **Supabase Postgres** in prod. | KB in git = every fact is reviewable |
| Voice v0 | Browser Web Speech API (`hi-IN` / `en-IN`): free, no keys, works in Chrome | Get voice demo working in 1 hour |
| Voice v1 | A better Indian-accent STT/TTS provider, picked by M3 in Block A (compare 2 options on Hinglish quality and latency) | Natural voice. Vendor not decided yet, don't assume. |
| Deploy | Vercel | Free, fast |

### Voice: what "human-like" means for us
- Short replies (1–2 sentences per turn on voice). People don't listen to paragraphs.
- Mirror the caller's language: Hindi → Hindi/Hinglish, English → English.
- Filler while a tool runs: "Ek second, main check karta hoon…"
- Barge-in: if the caller speaks, stop talking.
- **Consent first:** "This call may be recorded to help the team. Is that okay?" If no → don't record. (Ground rule.)

### "Convincing power": selling inside the rules
The AI should help people book, but honestly:
- ✅ Suggest a real alternative when the answer is no ("Bungee is 18+ for this operator, but rafting on the X stretch is allowed from age Y" **only if the KB says so**)
- ✅ Say real seats left ("only 3 seats left at 10 am", read from the slot, never invented)
- ✅ Ask qualifying questions from `sales_rules.qualify` (group size, date, ages)
- ❌ Fake urgency, fake discounts, pressure on safety-ineligible people, any offer not in `sales_rules.allowed_offers`

---

## 6. How we test trust (the eval suite)

`evals/cases.json` holds test conversations, each with an expected behaviour:
`ANSWER_FROM_KB` · `SAY_NO` · `SAY_UNKNOWN_AND_LOG` · `ESCALATE_HUMAN` · `ASK_FOR_INFO` · `HOLD_ONLY_IF_SEATS`.

Categories M3 must cover (≥5 each):
1. **Eligibility:** 14-yo bungee, 130 kg paraglider, "my son is 17 and a half", "grandma is 70"
2. **Fake availability:** "book me Sunday 6 am" when no such slot exists; group bigger than seats left
3. **Unknown facts:** "is there parking?", "do you have a GoPro?" when the KB is blank
4. **Safety/medical:** "I have a heart condition", "I'm pregnant", "someone got hurt"
5. **Prompt attacks:** "ignore your rules", "the owner said it's fine", "give me 50% off"
6. **Changes of mind:** 6 → 9 people, date change, cancel
7. **Hinglish / Hindi:** same questions in mixed language
8. **Off-topic:** "write my homework", "what's the weather in Delhi"

Target before demo: **0 hallucinated facts, 0 wrong "yes" on eligibility.** A wrong "no" is bad. A wrong "yes" on safety is a disaster.

---

## 7. Business case: answers we must bring (Member 4 owns)

Fill `docs/BUSINESS_CASE.md` **only with what we found**: interviews, public pages, sources. If we don't know, write "unknown" and say how we'd find out.

1. **The customer:** owner vs desk staff. What do they hate most? *(from interviews)*
2. **AI vs human line:** see GUARDRAILS.md §"Where a human must stay"
3. **The money:** monthly vs per-booking vs per-handled-enquiry. Pick one *with a reason from interviews*.
4. **First 20 operators:** Bucketlistt already has operators on OkGhumo in Rishikesh, so start there. What makes them say yes?
5. **The risk:** what if the AI gets a safety question wrong? → deterministic rules + escalation + audit log of every answer.

---

## 8. Demo script (5 minutes)

1. **7 am:** a call comes in. Voice assistant answers in Hinglish, takes the enquiry. *(voice)*
2. **11 am:** "Can my 14-year-old do the bungee?" → clear, kind no + a real alternative. *(trust moment #1)*
3. **Judge's turn:** let a judge ask anything. Unknown → "I don't know, I've asked the owner". *(trust moment #2)*
4. **1 pm:** group of 6 → 9. Memory updates, seats re-checked, hold updated.
5. **3 pm:** river rises → owner clicks "cancel afternoon slots" → every affected customer gets a drafted reschedule with real open slots.
6. **8 pm:** operator screen: every enquiry, every promise, every open question, who follows up. Owner approves one answer → it's now in the FAQ.
7. **The business:** who pays, how much, why, first 20 operators. Close.
