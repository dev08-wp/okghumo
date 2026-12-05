# Operator knowledge base (`data/operators/*.json`)

Owner: **Member 4**. Schema: `src/lib/kb/types.ts` (the app refuses to start a chat if the JSON breaks it).

## Ground rules
- Every operator here is **made up** (`"_concept": true`), as the problem statement requires. No real phone numbers, no real people.
- The team **decides** the concept operator's facts together and logs them in `docs/DECISIONS.md`. Nobody (human or Claude) fills fields with guesses.
- **`null` = unknown.** Leave a field `null` if we haven't decided it. The assistant will then say "I don't know, I'll ask the owner". That's a feature: it's how we demo honesty.
- To say "no limit", write an explicit number (e.g. `max_age: 120`), never `null`.

## Shape of one activity (format only, values are placeholders)
```jsonc
{
  "id": "<kebab-id>",
  "name": "<name>",
  "description": null,
  "price_inr": null,          // number when decided
  "price_note": null,         // e.g. "per person"
  "duration_min": null,
  "includes": null,           // ["...", "..."] when decided
  "rules": {
    "min_age": null, "max_age": null, "guardian_required_under": null,
    "min_weight_kg": null, "max_weight_kg": null,
    "blocked_conditions": [],              // lowercase keywords → hard NO
    "escalate_any_health_condition": true  // keep true: health = human decides
  }
}
```

## One slot
```jsonc
{ "id": "<activity-id>-<date>-<hhmm>", "activity_id": "<activity-id>", "start": "YYYY-MM-DDTHH:MM",
  "capacity": 0, "booked": 0, "status": "open" }
```

`data/runtime/` is local runtime data (customers, holds). It's gitignored.
