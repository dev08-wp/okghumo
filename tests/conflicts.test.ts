import { test } from "node:test";
import assert from "node:assert/strict";
import { findConflicts, undecidedFields } from "../src/lib/kb/conflicts.ts";
import { checkOffers } from "../src/lib/rules/offers.ts";
import { checkEligibility } from "../src/lib/rules/eligibility.ts";
import { activity, kb } from "./fixture.ts";

test("clean listing has no conflicts", () => {
  assert.deepEqual(findConflicts(kb()), []);
});

test("FAQ saying a different min age than the rule is a conflict (the real 12 vs 14 problem)", () => {
  const k = kb({ faq: [{ q: "Minimum age for Test Rafting?", a: "Kids below 12 years are not allowed", approved_by: "owner" }] });
  const c = findConflicts(k);
  assert.equal(c.length, 1);
  assert.match(c[0].message, /age 12/);
});

test("description restating the SAME rule is fine", () => {
  const k = kb({ activities: [activity({ description: "Minimum age 14. Max 100 kg." })] });
  assert.deepEqual(findConflicts(k), []);
});

test("'10 years of experience' is not an age", () => {
  const k = kb({ activities: [activity({ description: "Guides with 10 years of experience" })] });
  assert.deepEqual(findConflicts(k), []);
});

test("weight in text that disagrees is a conflict", () => {
  const k = kb({ activities: [activity({ description: "Max weight 110 kg" })] });
  assert.match(findConflicts(k)[0].message, /110 kg/);
});

test("item both included and excluded is a conflict", () => {
  const k = kb({ activities: [activity({ includes: ["Photos"], excludes: ["photos"] })] });
  assert.equal(findConflicts(k)[0].field, "includes/excludes");
});

test("text says photos cost extra while photos are included → conflict", () => {
  const k = kb({ activities: [activity({ includes: ["Photos"], description: "Photos at additional charges" })] });
  assert.equal(findConflicts(k).length, 1);
});

test("min age above max age is a conflict", () => {
  const a = activity();
  a.rules.min_age = 50;
  a.rules.max_age = 20;
  a.rules.guardian_required_under = null;
  assert.match(findConflicts(kb({ activities: [a] }))[0].message, /above max age/);
});

test("trip plan longer than trip duration is a conflict", () => {
  const day = { day: 1, title: null, stay: null, meals: null, food_note: null, activities: [] };
  const a = activity({ type: "multi_day_trip", duration_days: 1, itinerary: [day, { ...day, day: 2 }] });
  assert.equal(findConflicts(kb({ activities: [a] }))[0].field, "itinerary");
});

test("undecided fields are listed so the owner knows what the AI can't answer", () => {
  assert.ok(undecidedFields(activity()).includes("price"));
});

test("offers apply only when every condition is met; missing info is never assumed", () => {
  const offers = [{ id: "o", text: "group deal", activity_ids: null, min_group_size: 8, valid_from: null, valid_to: "2026-12-31" }];
  assert.equal(checkOffers(offers, { activity_id: "act", group_size: 9, date: "2026-12-12" })[0].status, "applies");
  assert.equal(checkOffers(offers, { activity_id: "act", group_size: 6, date: "2026-12-12" })[0].status, "does_not_apply");
  assert.equal(checkOffers(offers, { activity_id: "act", group_size: null, date: "2026-12-12" })[0].status, "needs_info");
  assert.equal(checkOffers(offers, { activity_id: "act", group_size: 9, date: "2027-01-02" })[0].status, "does_not_apply");
});

test("owner's chip 'pregnancy' blocks a customer who says 'pregnant'", () => {
  const r = checkEligibility(activity().rules, { age: 30, weight_kg: 60, conditions: ["I am pregnant"] });
  assert.equal(r.status, "DENIED");
});
