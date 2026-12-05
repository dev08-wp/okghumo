# Business case

> Rule: only write what we **found** (interview, public page, measured). Put the source next to every claim.
> If unknown, write `UNKNOWN` and how we'll find out. No invented numbers.

## 1. The customer: who is it really for?
- Decision: **Owner** (see PLAN.md §1). Evidence: _TODO from interviews_
- What they hate most about their day: _TODO (quote + source)_

## 2. AI and humans: where's the line?
See `GUARDRAILS.md` → "Where a human must stay". Add evidence from interviews: _TODO_

## 3. The money: what would an operator pay?
| Model | For | Against | Evidence |
|---|---|---|---|
| Flat monthly | Simple, predictable | Seasonal businesses pay in off-season | _TODO_ |
| Per confirmed booking | Pays only when it works | Hard to attribute; overlaps OkGhumo/Bucketlistt fees | _TODO_ |
| Per handled enquiry/call | Matches the "missed calls" pain | Feels like a meter running | _TODO_ |

- What Bucketlistt / OkGhumo charge today (from bucketlistt.com / okghumo.in): _TODO with link_
- Our pick + price + why: _TODO after interviews_
- What an operator said they'd pay (quote): _TODO_

## 4. The first 20 operators
- Who first: _TODO_ (likely existing OkGhumo operators in Rishikesh, to verify)
- What makes them say yes: _TODO_
- Pilot offer: _TODO_

## 5. The risk
| Risk | Prevention |
|---|---|
| AI says yes to an unsafe person | Code-level eligibility, human confirms every booking |
| AI invents a price/slot | Tool-only facts + grounding check + evals |
| Customer data leak | No real data in demo; server-side keys; per-operator data separation |
| Voice recorded without consent | Consent prompt before recording |
| _TODO more from interviews_ | |
