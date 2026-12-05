# Product: OkGhumo AI Desk (concept)

An **add-on module inside OkGhumo**, not a separate install. The owner already lives in OkGhumo (web + phone app), and OkGhumo already holds activities, slots, capacity, bookings and customers. We add the part it's missing: **someone who answers every call and message, never makes things up, and hands over cleanly when it doesn't know.**

> Everything below that the demo fakes is marked **[SIMULATED]**. The ground rules forbid real phone numbers, real payments and real customer data.

---

## 1. Changes to our first workflow idea (and why)

| Original idea | Change | Why |
|---|---|---|
| Owner buys software and installs it on a laptop | **A module inside OkGhumo**: web + the OkGhumo phone app. Nothing to install. | OkGhumo is already cloud + Android/iOS. The owner is by the river on Saturday, not at a laptop. The operator screen must work **on a phone first**. |
| Demo a Pune → Kashmir multi-day trip | **Main demo = a day-activity operator** (rafting/bungee with slots). Multi-day trip = **second operator** (bonus: "works for more than one operator"). | OkGhumo's real clients are Rishikesh day-activity operators, and the brief is "a Saturday at a rafting company". The same listing form handles both. |
| Connect to Bucketlistt and all other apps so bookings sync | **OkGhumo stays the single source of truth for seats.** Bucketlistt bookings already flow through OkGhumo (same company). Other channels go in through one "add booking" endpoint. In the demo, a **[SIMULATED] Bucketlistt booking** button drops seats live. | There are no public APIs for "all other apps", and we can't build them in 48 h. What matters for trust: the AI always reads the **same seat count** the owner sees. |
| AI holds seats | Holds **expire** (e.g. 30 min, owner sets it) unless the customer pays the 10% in OkGhumo. | Otherwise an unpaid AI hold blocks real customers forever. That's a loophole. |
| AI picks up calls | AI answers **only when staff don't pick up within N rings, or out of office hours** (owner sets this). The demo call happens in the browser **[SIMULATED]**. | Owners want their own people answering first. The AI covers the gaps (7 am call, 10 am rush). Real phone numbers are forbidden in the demo. |
| AI hands the call to staff | **Warm transfer with a summary.** If nobody picks up: the AI tells the caller a callback is coming (no promised time unless the owner set one), creates a **callback task** with the full summary, and sends a WhatsApp recap to the caller. | Staff never re-ask what the caller already said. The caller is never left hanging. |
| Owner replies on the questions page → AI sends it on WhatsApp | Two buttons: **"Reply to this customer only"** and **"Reply + teach the AI"**. Taught answers can have an **expiry date**. | Some answers are personal ("yes, your group can come at 11"). Some are temporary ("river closed today"). They must not become permanent truth. |
| If the same question repeats, update AI memory | The AI **groups similar unknown questions** ("asked 7× this week") and **suggests** an FAQ. It **never learns by itself**: the owner approves every new answer. | Self-learning from customers' messages is how hallucinations and prompt attacks get in. |
| Status: calls, confirmed, not confirmed, cancelled | A clear **funnel** per customer: Enquiry → Qualified → Held → Confirmed (10% paid) → Done / Cancelled / Lost (hold expired, no reply). Plus **"Needs you now"** at the top. | Owners act on exceptions, not on totals. |

---

## 2. How it works: the owner's journey

### Step 1: Turn it on (one time)
OkGhumo → **AI Desk** → On. The owner sets:
- Which languages (Hindi / English / Hinglish)
- When the AI answers: after N rings / outside office hours / always on WhatsApp
- Who gets handovers (staff names + their phones **[SIMULATED]**)
- Hold expiry time, callback promise (or none)

### Step 2: Add or check a listing (the upload form)
Most fields already exist in OkGhumo (price, slots, capacity). The AI Desk adds the fields customers actually ask about. **Pick from a list first; type only if it's not there.**

| Section | Fields (pick list → or type) |
|---|---|
| Basics | Type (day activity / multi-day trip), name, location / route (from → to), duration |
| Price | Price per person, what it includes / excludes (chips: transport, gear, guide, meals, stay, photos…), price note |
| Offers | Each offer has **conditions**: min group size, valid dates, who can apply. No conditions = the AI won't offer it. |
| **Safety rules (required)** | Min age, max age, guardian under age, min/max weight, health conditions that are a hard no (chips: heart, pregnancy, epilepsy, recent surgery…). Each field must be **set** or marked **"I haven't decided"**. It can't be skipped silently. |
| Trip plan (multi-day) | Day-by-day: where they go, **stay** (hotel/camp/homestay + type of room), **meals** (which meals included, veg/non-veg/Jain), activities |
| Logistics | Meeting point, what to bring, documents needed (ID, permits for Kashmir etc.) |
| Policies | Cancellation, weather, refund, payment (10% to reserve) |
| Media | Photos, videos (the AI sends these on WhatsApp; on a call it offers to send them) |

**Three things that make it trustworthy:**
1. **Conflict check on save.** If a field disagrees with another one (age 12 in rules vs 14 in FAQ, "photos included" vs "photos extra"), the form **blocks saving** until the owner picks one. *(Real Bucketlistt listings have this exact problem, see RESEARCH.md.)*
2. **Paste-to-fill (optional).** Paste an old listing or WhatsApp message → the AI fills a **draft**, with every field marked "AI suggested, please confirm". Nothing goes live until the owner taps confirm on each field.
3. **"Ask the AI" preview** at the bottom: the owner types a test question ("can a 13-year-old come?") and sees exactly what the AI will say and **which field it used**.

### Step 3: Saturday: the AI works
| Time | What happens |
|---|---|
| 7 am | Call, office closed → AI answers, Hinglish, takes the enquiry, holds seats if asked, sends a WhatsApp recap |
| 10 am | 3 WhatsApps at once → AI answers all 3 in parallel |
| 11 am | "Can my 14-year-old bungee?" → rules engine says no → kind no + an alternative the kid **is** allowed |
| 11:30 | "I have a back injury" → AI doesn't advise → warm transfer → staff busy → callback task + "a person will call you" |
| 1 pm | Group 6 → 9 → memory updated (history kept), seats re-checked, **one** hold updated |
| 2 pm | **[SIMULATED]** Bucketlistt booking comes in → seats drop → the AI now says "only 2 left" |
| 3 pm | Owner taps **"Cancel 3 pm & 4 pm: river high"** → every affected customer gets a drafted message with real open slots → owner taps send |
| 8 pm | Owner opens the dashboard (below) |

### Step 4: 8 pm: the owner screen
```
┌─────────────────────────────────────────────────────────────┐
│  TODAY · <date>              [Calls n] [Chats n]             │
│  ⚠ NEEDS YOU NOW (n)                                         │
│   • Callback: health question · <customer> · <time> · unassigned│
│   • n unanswered questions (1 asked n× this week)            │
│   • AI reply blocked by safety check · view                  │
├─────────────────────────────────────────────────────────────┤
│  FUNNEL   Enquiries n → Held n → Confirmed n → Done n         │
│           Cancelled n · Lost (hold expired) n                │
├──────────────────────────────┬──────────────────────────────┤
│  CUSTOMERS                   │  QUESTIONS INBOX              │
│  <customer> · group n · <act>│  "<question>" (n×)            │
│   Held <time> · expires <t>  │   [Reply to this customer]    │
│   history: 6 → 9             │   [Reply + teach the AI] ⏳ expiry│
│  <customer> · DENIED (age)   │                               │
│   offered <alt> → Held       │  CALLBACKS                     │
│  …                           │  <customer> · <reason> · urgent│
├──────────────────────────────┴──────────────────────────────┤
│  Tap any AI message → "Answered from: <activity> › Min age   │
│  (set by owner, <date>)". Every answer has a source.         │
└─────────────────────────────────────────────────────────────┘
```
*(Layout sketch only: every `n` / `<…>` is filled from real store data at runtime.)*
**Every number on this screen is counted from real events in the store.** If we don't have it, the tile shows "—".

---

## 3. What the AI does vs what stays human

| AI does | Human does |
|---|---|
| Answer from listing fields only | Decide listing facts (and approve AI drafts of them) |
| Say no on clear age/weight rules | Any health, injury, pregnancy question |
| Hold seats (they expire) | Confirm, take payment (OkGhumo, 10%) |
| Answer calls when staff don't | Take transferred calls and callbacks |
| Collect and remember group details | Refunds, complaints, bargaining beyond set offers |
| Suggest FAQ from repeated questions | Approve every new answer |
| Draft reschedule / reminder messages | Press send, cancel slots |

---

## 4. Loopholes we closed (put these in the pitch)

1. **Conflicting data**: blocked at upload (conflict check), so the AI never has to choose.
2. **Stale data**: seats come live from OkGhumo; taught answers can expire; every listing shows "last checked by owner on …".
3. **Unpaid holds blocking seats**: holds expire.
4. **Double booking across channels**: one seat count; holds check it atomically.
5. **Prompt attacks** ("owner said it's fine", "give me 50% off"): instructions only come from the owner's settings; offers need conditions.
6. **Self-learning gone wrong**: nothing learned without owner approval.
7. **Dropped handover**: a failed transfer becomes a callback task plus a WhatsApp recap. Never silence.
8. **Voice consent**: the AI says the call may be recorded and asks; if no, it doesn't record.
9. **WhatsApp rules (real-world note)**: the WhatsApp Business API only allows free-form replies within 24 h of the customer's last message; after that it needs pre-approved templates. Our "owner replies later" flow must use a template like "We have an answer to your question, reply to see it". In the demo it's **[SIMULATED]**.
10. **Owner overwhelmed by AI noise**: "Needs you now" shows only what needs a human; the rest is summary.

---

## 5. What we build in 48 h vs what we only show as concept

| Build for real | Simulated in demo | Concept slide only |
|---|---|---|
| Listing form (pick lists, required safety fields, conflict check, Ask-the-AI preview) | Phone call (browser voice) | Real telephony / call forwarding |
| AI chat + voice with tools, rules engine, grounding check | WhatsApp thread (in-app mock) | WhatsApp Business API + templates |
| Customer memory with history | Bucketlistt booking arriving (button) | Live OkGhumo / Bucketlistt / OTA sync |
| Holds with expiry, funnel statuses | Staff transfer ("staff didn't pick up") | Payments (OkGhumo already does it) |
| Owner screen (Needs-you-now, funnel, customers, questions inbox, callbacks, source per answer) | | Paste-to-fill from old listings (P2, build if time) |
| Reply-to-customer / Reply + teach (with expiry) | | |
| Cancel slot → reschedule drafts | | |
| Second operator: multi-day trip | | |
