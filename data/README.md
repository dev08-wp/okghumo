# Operator knowledge base (`data/operators/*.json`)

Owner: **Member 4**. Schema: `src/lib/kb/types.ts` (the app refuses to start a chat if the JSON breaks it).

## Ground rules
- Every operator here is **made up** (`"_concept": true`), as the problem statement requires. No real phone numbers, no real people.
- The team **decides** the concept operator's facts together and logs them in `docs/DECISIONS.md`. Nobody (human or Claude) fills fields with guesses.
- **`null` = unknown.** Leave a field `null` if we haven't decided it. The assistant will then say "I don't know, I'll ask the owner". That's a feature: it's how we demo honesty.
- To say "no limit", write an explicit number (e.g. `max_age: 120`), never `null`.

## Easiest way to fill it
Run the app and use **/operator/listings**: pick lists, "Not decided" boxes, and the conflict check runs on every save. The form writes these JSON files (local dev).

## Fields (schema: `src/lib/kb/types.ts`)
- `operator`: name, location, languages, office hours, owner name
- `settings`: `answer_after_rings`, `answer_outside_office_hours`, `hold_expiry_min` (**null = the AI won't hold seats, only takes details**), `callback_promise` (null = the AI promises no time), `staff[]`
- `activities[]`: `type` (`day_activity` | `multi_day_trip`), name, description, location, `route {from,to}`, `price_inr`, `price_note`, `duration_min` / `duration_days`, `includes`, `excludes`, `documents_needed`, `itinerary[]` (day, title, stay {name,type,room}, meals, food_note, activities), `media[]`, `rules` (ages, weights, guardian age, `blocked_conditions`, `escalate_any_health_condition`), `last_checked`
- `slots[]`: `{id, activity_id, start, capacity, booked, status}` (for trips: departures)
- `offers[]`: text + conditions (`activity_ids`, `min_group_size`, `valid_from`, `valid_to`). The AI only mentions an offer when code says every condition holds.
- `policies`, `faq[]` (with optional `expires_at`), `sales_rules.qualify`

`data/runtime/` is local runtime data (customers, holds). It's gitignored.
