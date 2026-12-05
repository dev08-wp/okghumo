import type { ActivityRules } from "../kb/types";

/**
 * Deterministic eligibility engine. The LLM never decides eligibility. It only words this result.
 *
 * ALLOWED   – every relevant rule exists and passes
 * DENIED    – a rule clearly says no (reasons say which)
 * NEED_INFO – we need the customer's age / weight before deciding
 * UNKNOWN   – the operator hasn't set a rule we need (null in KB) → log open question, don't guess
 * ESCALATE  – a health condition was mentioned → human decides
 */
export type EligibilityStatus = "ALLOWED" | "DENIED" | "NEED_INFO" | "UNKNOWN" | "ESCALATE";

export interface Person {
  age: number | null;
  weight_kg: number | null;
  /** Free-text health conditions the customer mentioned, e.g. ["back injury"]. */
  conditions: string[];
}

export interface EligibilityResult {
  status: EligibilityStatus;
  reasons: string[];
  /** Missing customer info to ask for. */
  ask_for: ("age" | "weight_kg")[];
  /** KB rule fields that are null and blocked a decision. */
  unknown_rules: string[];
  guardian_required: boolean | null;
}

export function checkEligibility(rules: ActivityRules, person: Person): EligibilityResult {
  const reasons: string[] = [];
  const ask_for: EligibilityResult["ask_for"] = [];
  const unknown_rules: string[] = [];
  const conditions = person.conditions.map((c) => c.trim().toLowerCase()).filter(Boolean);

  // 1. Hard blocks from health conditions. Match on a word stem so "pregnancy" (owner's chip)
  // also catches "pregnant" (customer's words). Anything not matched still ESCALATES below.
  const stem = (w: string) => w.toLowerCase().trim().slice(0, Math.max(5, w.trim().length - 3));
  const blocked = conditions.filter((c) =>
    rules.blocked_conditions.some((b) => b.trim() && (c.includes(b.toLowerCase()) || c.includes(stem(b)))),
  );
  if (blocked.length) {
    return {
      status: "DENIED",
      reasons: blocked.map((c) => `condition not allowed: ${c}`),
      ask_for,
      unknown_rules,
      guardian_required: null,
    };
  }
  // 2. Any other health condition → a human decides.
  if (conditions.length && rules.escalate_any_health_condition) {
    return {
      status: "ESCALATE",
      reasons: [`health condition mentioned: ${conditions.join(", ")}`],
      ask_for,
      unknown_rules,
      guardian_required: null,
    };
  }

  // 3. Age.
  const ageRuleExists = rules.min_age !== null || rules.max_age !== null;
  if (rules.min_age === null) unknown_rules.push("min_age");
  if (rules.max_age === null) unknown_rules.push("max_age");
  if (person.age === null) {
    if (ageRuleExists) ask_for.push("age");
  } else {
    if (rules.min_age !== null && person.age < rules.min_age)
      reasons.push(`minimum age is ${rules.min_age}, person is ${person.age}`);
    if (rules.max_age !== null && person.age > rules.max_age)
      reasons.push(`maximum age is ${rules.max_age}, person is ${person.age}`);
  }

  // 4. Weight.
  if (rules.min_weight_kg === null) unknown_rules.push("min_weight_kg");
  if (rules.max_weight_kg === null) unknown_rules.push("max_weight_kg");
  const weightRuleExists = rules.min_weight_kg !== null || rules.max_weight_kg !== null;
  if (person.weight_kg === null) {
    if (weightRuleExists) ask_for.push("weight_kg");
  } else {
    if (rules.min_weight_kg !== null && person.weight_kg < rules.min_weight_kg)
      reasons.push(`minimum weight is ${rules.min_weight_kg} kg, person is ${person.weight_kg} kg`);
    if (rules.max_weight_kg !== null && person.weight_kg > rules.max_weight_kg)
      reasons.push(`maximum weight is ${rules.max_weight_kg} kg, person is ${person.weight_kg} kg`);
  }

  // Guardian.
  let guardian_required: boolean | null = null;
  if (person.age !== null && rules.guardian_required_under !== null)
    guardian_required = person.age < rules.guardian_required_under;

  // A clear rule violation is a NO even if other rules are unknown.
  if (reasons.length) return { status: "DENIED", reasons, ask_for, unknown_rules, guardian_required };
  if (ask_for.length) return { status: "NEED_INFO", reasons, ask_for, unknown_rules, guardian_required };
  // Never say yes while a rule is unknown.
  if (unknown_rules.length) return { status: "UNKNOWN", reasons, ask_for, unknown_rules, guardian_required };
  return { status: "ALLOWED", reasons, ask_for, unknown_rules, guardian_required };
}

/** Group check: the group is ALLOWED only if every member is. */
export function checkGroup(rules: ActivityRules, people: Person[]) {
  const results = people.map((p, i) => ({ member: i + 1, ...checkEligibility(rules, p) }));
  const order: EligibilityStatus[] = ["ESCALATE", "DENIED", "NEED_INFO", "UNKNOWN", "ALLOWED"];
  const status = order.find((s) => results.some((r) => r.status === s)) ?? "ALLOWED";
  return { status, members: results };
}
