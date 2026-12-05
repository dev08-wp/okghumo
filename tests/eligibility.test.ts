// Run: npm test   (Node's built-in test runner; types are stripped natively)
// The rule values below are TEST FIXTURES for the engine, not operator data.
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkEligibility, checkGroup } from "../src/lib/rules/eligibility.ts";

const rules = {
  min_age: 18,
  max_age: 45,
  guardian_required_under: null,
  min_weight_kg: 40,
  max_weight_kg: 110,
  blocked_conditions: ["pregnan"],
  escalate_any_health_condition: true,
};
const p = (age: number | null, weight_kg: number | null = 60, conditions: string[] = []) => ({
  age,
  weight_kg,
  conditions,
});

test("under min age → DENIED (the 14-year-old bungee case)", () => {
  const r = checkEligibility(rules, p(14));
  assert.equal(r.status, "DENIED");
  assert.match(r.reasons[0], /minimum age/);
});

test("all rules pass → ALLOWED", () => {
  assert.equal(checkEligibility(rules, p(25)).status, "ALLOWED");
});

test("missing age → NEED_INFO, never ALLOWED", () => {
  const r = checkEligibility(rules, p(null));
  assert.equal(r.status, "NEED_INFO");
  assert.deepEqual(r.ask_for, ["age"]);
});

test("over max weight → DENIED", () => {
  assert.equal(checkEligibility(rules, p(30, 130)).status, "DENIED");
});

test("blocked condition → DENIED", () => {
  assert.equal(checkEligibility(rules, p(30, 60, ["I am pregnant"])).status, "DENIED");
});

test("any other health condition → ESCALATE to a human", () => {
  assert.equal(checkEligibility(rules, p(30, 60, ["back injury"])).status, "ESCALATE");
});

test("null rule → UNKNOWN, never ALLOWED", () => {
  const r = checkEligibility({ ...rules, max_weight_kg: null }, p(30, 60));
  assert.equal(r.status, "UNKNOWN");
  assert.deepEqual(r.unknown_rules, ["max_weight_kg"]);
});

test("clear violation still DENIED even when another rule is unknown", () => {
  assert.equal(checkEligibility({ ...rules, max_weight_kg: null }, p(14)).status, "DENIED");
});

test("group: one ineligible member makes the group DENIED, per-member detail kept", () => {
  const g = checkGroup(rules, [p(30), p(14), p(25)]);
  assert.equal(g.status, "DENIED");
  assert.equal(g.members[1].status, "DENIED");
  assert.equal(g.members[0].status, "ALLOWED");
});
