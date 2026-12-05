import type { Activity, OperatorKB } from "./types";

/**
 * Conflict check, run when a listing is saved. A conflict BLOCKS saving until the owner picks one.
 * Reason: real listings say "min age 12" in one place and "14" in another (docs/RESEARCH.md).
 * If the data disagrees with itself, the AI would have to guess, so we stop it at the source.
 */
export interface Conflict {
  activity_id: string | null;
  field: string;
  message: string;
}

/** Text fields where an owner might restate a rule in words. */
function freeText(a: Activity, kb: OperatorKB): { where: string; text: string }[] {
  const out: { where: string; text: string }[] = [];
  if (a.description) out.push({ where: "description", text: a.description });
  if (a.price_note) out.push({ where: "price note", text: a.price_note });
  for (const f of kb.faq) out.push({ where: `FAQ "${f.q}"`, text: `${f.q} ${f.a}` });
  for (const [k, v] of Object.entries(kb.policies)) if (v) out.push({ where: `policy ${k}`, text: v });
  return out.filter((t) => mentionsActivity(t.text, a) || t.where === "description" || t.where === "price note");
}

function mentionsActivity(text: string, a: Activity): boolean {
  const t = text.toLowerCase();
  return a.name
    .toLowerCase()
    .split(/\W+/)
    .filter((w) => w.length > 3)
    .some((w) => t.includes(w));
}

const AGE_PATTERNS = [
  /(?:min(?:imum)?\s*age|age\s*limit|\bage)\D{0,12}\b(\d{1,2})\b/gi,
  /\b(\d{1,2})\s*(?:years?|yrs?)\b(?!\s*(?:of\s+)?(?:experience|exp))/gi,
  /(?:below|under)\s*(\d{1,2})\s*(?:years?|yrs?)?\s*(?:are\s*)?not\s*allowed/gi,
];
const WEIGHT_PATTERN = /(\d{2,3})\s*kg/gi;

function numbersFrom(text: string, patterns: RegExp[]): number[] {
  const out: number[] = [];
  for (const re of patterns) for (const m of text.matchAll(re)) out.push(Number(m[1]));
  return out;
}

export function findConflicts(kb: OperatorKB): Conflict[] {
  const out: Conflict[] = [];
  const ids = new Set<string>();

  for (const a of kb.activities) {
    const r = a.rules;
    const c = (field: string, message: string) => out.push({ activity_id: a.id, field, message });

    if (ids.has(a.id)) c("id", `two listings share the id "${a.id}"`);
    ids.add(a.id);

    if (r.min_age !== null && r.max_age !== null && r.min_age > r.max_age)
      c("rules.age", `min age ${r.min_age} is above max age ${r.max_age}`);
    if (r.min_weight_kg !== null && r.max_weight_kg !== null && r.min_weight_kg > r.max_weight_kg)
      c("rules.weight", `min weight ${r.min_weight_kg} kg is above max weight ${r.max_weight_kg} kg`);
    if (r.guardian_required_under !== null && r.min_age !== null && r.guardian_required_under <= r.min_age)
      c("rules.guardian", `guardian rule (under ${r.guardian_required_under}) can never apply: min age is ${r.min_age}`);

    const both = (a.includes ?? []).filter((x) =>
      (a.excludes ?? []).some((y) => y.trim().toLowerCase() === x.trim().toLowerCase()),
    );
    for (const x of both) c("includes/excludes", `"${x}" is listed as both included and excluded`);

    if (a.type === "multi_day_trip" && a.itinerary && a.duration_days !== null && a.itinerary.length > a.duration_days)
      c("itinerary", `trip is ${a.duration_days} days but the plan has ${a.itinerary.length} days`);

    // Rules restated in free text must match the structured rule.
    for (const t of freeText(a, kb)) {
      if (r.min_age !== null) {
        const ages = numbersFrom(t.text, AGE_PATTERNS).filter((n) => n >= 3 && n <= 99);
        const wrong = ages.filter((n) => n !== r.min_age && n !== r.max_age && n !== r.guardian_required_under);
        if (wrong.length)
          c("rules.min_age", `${t.where} mentions age ${wrong[0]}, but the age rule says min ${r.min_age}${r.max_age !== null ? `, max ${r.max_age}` : ""}`);
      }
      if (r.min_weight_kg !== null || r.max_weight_kg !== null) {
        const kgs = numbersFrom(t.text, [WEIGHT_PATTERN]);
        const wrong = kgs.filter((n) => n !== r.min_weight_kg && n !== r.max_weight_kg);
        if (wrong.length)
          c("rules.weight", `${t.where} mentions ${wrong[0]} kg, but the weight rule says ${r.min_weight_kg ?? "?"}–${r.max_weight_kg ?? "?"} kg`);
      }
      // "X included" in text while X is in excludes (and vice versa).
      for (const x of a.excludes ?? [])
        if (new RegExp(`${escape(x)}[^.]{0,30}includ`, "i").test(t.text))
          c("includes/excludes", `${t.where} says "${x}" is included, but it's in excludes`);
      for (const x of a.includes ?? [])
        if (new RegExp(`${escape(x)}[^.]{0,30}(extra|additional charge|not included)`, "i").test(t.text))
          c("includes/excludes", `${t.where} says "${x}" costs extra, but it's in includes`);
    }
  }

  for (const s of kb.slots)
    if (!kb.activities.some((a) => a.id === s.activity_id))
      out.push({ activity_id: s.activity_id, field: "slots", message: `slot ${s.id} points to a listing that doesn't exist` });

  for (const o of kb.offers)
    if (o.valid_from && o.valid_to && o.valid_from > o.valid_to)
      out.push({ activity_id: null, field: `offer ${o.id}`, message: "offer ends before it starts" });

  return out;
}

function escape(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Fields the owner hasn't decided (null). Not an error: the AI will say "I don't know" for these.
 * Shown on the listing form so the owner knows what the AI can't answer yet.
 */
export function undecidedFields(a: Activity): string[] {
  const out: string[] = [];
  const check = (name: string, v: unknown) => v === null && out.push(name);
  check("price", a.price_inr);
  check("description", a.description);
  check("includes", a.includes);
  check("min age", a.rules.min_age);
  check("max age", a.rules.max_age);
  check("min weight", a.rules.min_weight_kg);
  check("max weight", a.rules.max_weight_kg);
  check("guardian age", a.rules.guardian_required_under);
  if (a.type === "day_activity") check("duration (min)", a.duration_min);
  if (a.type === "multi_day_trip") {
    check("duration (days)", a.duration_days);
    check("route from", a.route?.from ?? null);
    check("route to", a.route?.to ?? null);
    if (!a.itinerary?.length) out.push("day-by-day plan");
  }
  return out;
}
