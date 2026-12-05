// TEST FIXTURE ONLY: values exist to exercise the code, not to describe any operator.
import type { Activity, OperatorKB } from "../src/lib/kb/types.ts";

export function activity(over: Partial<Activity> = {}): Activity {
  return {
    id: "act",
    type: "day_activity",
    name: "Test Rafting",
    description: null,
    location: null,
    route: null,
    price_inr: null,
    price_note: null,
    duration_min: null,
    duration_days: null,
    includes: null,
    excludes: null,
    documents_needed: null,
    itinerary: null,
    media: [],
    rules: {
      min_age: 14,
      max_age: 60,
      guardian_required_under: 18,
      min_weight_kg: 40,
      max_weight_kg: 100,
      blocked_conditions: ["pregnancy"],
      escalate_any_health_condition: true,
    },
    last_checked: null,
    ...over,
  };
}

export function kb(over: Partial<OperatorKB> = {}): OperatorKB {
  return {
    _concept: true,
    operator: { id: "test-op", name: "Test Op", location: null, languages: [], office_hours: null, owner_name: null },
    settings: { answer_after_rings: null, answer_outside_office_hours: true, hold_expiry_min: 30, callback_promise: null, staff: [] },
    activities: [activity()],
    slots: [
      { id: "s10", activity_id: "act", start: "2026-12-12T10:00", capacity: 10, booked: 2, status: "open" },
      { id: "s14", activity_id: "act", start: "2026-12-12T14:00", capacity: 10, booked: 0, status: "open" },
      { id: "s16", activity_id: "act", start: "2026-12-12T16:00", capacity: 4, booked: 0, status: "open" },
    ],
    policies: { cancellation: null, weather: null, payment: null, refund: null, what_to_bring: null, meeting_point: null },
    offers: [],
    faq: [],
    sales_rules: { qualify: [] },
    ...over,
  };
}
