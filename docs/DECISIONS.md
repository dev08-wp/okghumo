# Decisions log

One line per decision: date · decision · why · who.

- 2026-12-05 · Build for the **owner**, not desk staff · owner pays and owns the 8 pm problem · team
- 2026-12-05 · Facts only via tools; `null` = unknown · trust is the judging bar · Devraj
- 2026-12-05 · Eligibility decided by code, not the model · a wrong "yes" on safety can't be left to the model · Devraj
- 2026-12-05 · AI holds seats, owner confirms · AI never promises · team
- 2026-12-05 · Product = module inside OkGhumo (web + app), not a desktop install · OkGhumo is already cloud + Android/iOS; owner is on the move · team
- 2026-12-05 · Main demo = day-activity operator; multi-day trip = 2nd operator · OkGhumo's clients are Rishikesh day-activity operators; brief is a rafting Saturday · team
- 2026-12-05 · Holds expire unless paid · unpaid holds would block real customers · team
- 2026-12-05 · AI answers after N rings / off-hours; warm transfer; failed transfer → callback task + WhatsApp recap · owners want staff first; caller never left hanging · team
- 2026-12-05 · Owner reply has two modes: this customer only / teach the AI (with optional expiry); AI never self-learns · stops one-off or temporary answers becoming permanent truth · team
- 2026-12-05 · Conflict check at listing save · real Bucketlistt listing has age 12 vs 14 on the same page (RESEARCH.md) · team
- 2026-12-05 · CONCEPT operator: first policies, 3 offers and callback promise entered via the listing form (`data/operators/concept-operator.json`) · team's made-up values for testing; name, business details and activities still TODO · Devraj
- 2026-12-05 · MVP = missed call → instant WhatsApp message → chatbot (FAQ word for word first, AI for the rest, owner replies in the same chat); simulated, no real numbers · mentor's direction; keeps the no-real-phone-numbers rule · Devraj
- 2026-12-05 · Real prototype path: Android MacroDroid (missed call) + AutoResponder (WhatsApp replies) calling secret-protected webhooks; desk replies only to recent missed callers; owner can take over · works today for free; unofficial WhatsApp automation, so spare SIM, and real numbers need mentor OK · Devraj
- 2026-12-05 · FAQ document = owner's FAQ + answers quoting listing fields, built in code; empty field → no answer; age/weight/health never canned · a FAQ we wrote ourselves would invent operator facts · Devraj
- 2026-12-05 · Caller recognised from our own records (holds, past chats); Bucketlistt lookup is a later integration in one function · no access to Bucketlistt's customer data · Devraj
- 2026-12-05 · "0" / "talk to a person" / refund / complaint → numbered ticket decided in code, one open ticket per customer, owner's closing note goes to the customer · nobody left without a person or an answer, not left to the model · Devraj
- 2026-12-05 · Unanswered questions grouped by count; owner's "add to FAQ" is the only way an answer enters the FAQ · the bot never learns on its own · Devraj
- 2026-12-05 · "Nobody left behind" list on Today; follow-ups to silent callers are drafts the owner sends · unasked automated WhatsApp messages risk the number · Devraj
- 2026-12-05 · CONCEPT operator listing: spelling and capitals fixed (no facts changed), trip shown as "Pune to Kashmir" (id unchanged) · public demo website shows this text word for word · Devraj
- _TODO_ · CONCEPT operator name + activities · · Member 4
- _TODO_ · Voice v1 provider · · Member 3
- _TODO_ · Prod DB (Supabase?) · · Friend
