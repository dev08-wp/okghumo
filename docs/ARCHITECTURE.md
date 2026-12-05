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

## Folders

| Path | What | Owner |
|---|---|---|
| `data/operators/*.json` | Operator knowledge base (CONCEPT operator for demo) | Member 4 |
| `src/lib/kb/` | KB types (zod) + loader | Devraj (types shared, announce changes) |
| `src/lib/rules/` | Deterministic eligibility engine | Devraj |
| `src/lib/ai/` | Prompt, tools, agent loop, grounding | Devraj |
| `src/lib/store/` | Customers, enquiries, holds, open questions, follow-ups | Friend |
| `src/app/api/` | Route handlers (server only, keys live here) | Friend (chat route: Devraj) |
| `src/app/` pages | Customer chat `/`, operator screen `/operator` | Friend + Member 5 |
| `evals/` | Adversarial test cases + runner | Member 3 |
| `tests/` | Unit tests (`npm test`) | Whoever writes the code |

## Data model (runtime store)

- **Customer**: `id, operatorId, name, phone (fake only), language, profile {activity, date, groupSize, members[{age, weightKg}]}, history[{field, from, to, at}]`
- **Enquiry**: one per conversation turn-set: `id, customerId, channel (chat|voice), summary, status (open|held|needs_human|done), createdAt`
- **Hold**: `id, slotId, customerId, seats, status (held|confirmed|released)`. Only the operator sets `confirmed`.
- **OpenQuestion**: `id, customerId, question, answer?, approved (bool)`. Approved ones feed `search_faq`.
- **FollowUp**: `id, customerId, reason, owner (who), due, status`

## Secrets
- `ANTHROPIC_API_KEY` only in `.env.local` / Vercel env. Never in `src/app/**/page.tsx` or any `"use client"` file.
- Check before every deploy: `grep -rn "sk-ant" src/ public/` → must be empty.
