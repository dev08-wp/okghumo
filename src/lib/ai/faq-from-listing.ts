import type { OperatorKB } from "../kb/types.ts";
import type { FaqEntry } from "./faq.ts";
import { activeOffers, offerConditions } from "../rules/offers.ts";
import { taughtAnswers } from "../store/index.ts";

/**
 * Builds FAQ answers from the owner's own listing fields, quoting their values exactly.
 * NOTHING here is invented: a field the owner left empty (null / "" / []) produces no answer,
 * so that question goes to the AI desk, which says it doesn't know and logs it for the owner.
 *
 * Deliberately left out: age, weight and health. Those are decided per person by the rules engine
 * (src/lib/rules/eligibility.ts), never by a canned answer.
 */
const has = (s: string | null | undefined): s is string => !!s && s.trim() !== "";
const clean = (s: string) => s.trim().replace(/\s+/g, " ");
const list = (xs: string[] | null | undefined) => (xs ?? []).map(clean).filter(Boolean);
export const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/** "name: value" per activity that has the value; one activity → just the value. */
function perActivity(kb: OperatorKB, value: (a: OperatorKB["activities"][number]) => string | null): string | null {
  const rows = kb.activities.map((a) => ({ name: clean(a.name), v: value(a) })).filter((r): r is { name: string; v: string } => !!r.v);
  if (!rows.length) return null;
  if (kb.activities.length === 1) return rows[0].v;
  return rows.map((r) => `${r.name}: ${r.v}`).join("\n");
}

export function listingFaqs(kb: OperatorKB, today: string): FaqEntry[] {
  const out: FaqEntry[] = [];
  const add = (key: string, q: string, a: string | null, also: string[]) => {
    if (a && a.trim()) out.push({ key: `data:${key}`, q, a: a.trim(), also, source: "data" });
  };
  const op = kb.operator;
  const p = kb.policies;

  add(
    "trips",
    "What trips and activities do you offer?",
    kb.activities.length ? `We offer: ${kb.activities.map((a) => clean(a.name)).join(", ")}.` : null,
    ["which trips do you have", "what activities", "trips list", "kaun kaun se trip", "tour packages", "what packages"],
  );
  add(
    "price",
    "What is the price?",
    perActivity(kb, (a) => (a.price_inr === null ? null : `${inr(a.price_inr)}${has(a.price_note) ? ` ${clean(a.price_note)}` : ""}`)),
    ["price", "cost", "rate", "charges", "fees", "price kya hai", "trip cost", "package price", "kitna paisa"],
  );
  add(
    "duration",
    "How long is the trip?",
    perActivity(kb, (a) =>
      a.duration_days !== null
        ? `${a.duration_days} day${a.duration_days === 1 ? "" : "s"}`
        : a.duration_min !== null
          ? `${a.duration_min} minutes`
          : null,
    ),
    ["duration", "how many days", "kitne din", "how long", "trip length"],
  );
  add(
    "route",
    "What is the route?",
    perActivity(kb, (a) => (a.route && has(a.route.from) && has(a.route.to) ? `${clean(a.route.from)} to ${clean(a.route.to)}` : null)),
    ["route", "where does the trip go", "kahan se kahan", "start and end"],
  );
  add(
    "includes",
    "What is included?",
    perActivity(kb, (a) => (list(a.includes).length ? `Included: ${list(a.includes).join(", ")}.` : null)),
    ["inclusions", "what is included", "what's included", "kya kya included", "includes", "package includes", "food and stay included"],
  );
  add(
    "excludes",
    "What is not included?",
    perActivity(kb, (a) => (list(a.excludes).length ? `Not included: ${list(a.excludes).join(", ")}.` : null)),
    ["exclusions", "not included", "excluded", "extra charges", "kya included nahi"],
  );
  add(
    "documents",
    "What documents are needed?",
    perActivity(kb, (a) => (list(a.documents_needed).length ? `Please carry: ${list(a.documents_needed).join(", ")}.` : null)),
    ["documents", "which documents", "id proof", "documents required", "kaunse documents", "papers needed"],
  );

  const policy = (key: keyof OperatorKB["policies"], q: string, label: string, also: string[]) =>
    add(key, q, has(p[key]) ? `${label}: ${clean(p[key]!)}` : null, also);
  policy("cancellation", "What is the cancellation policy?", "Cancellation policy", [
    "cancellation policy", "cancel policy", "cancel kar sakte", "cancellation rules",
  ]);
  // Two-word phrasings only: "I want a refund" is a request for a person (request_human), not this answer.
  policy("refund", "What is the refund policy?", "Refund policy", ["refund policy", "refund rules"]);
  policy("payment", "How do I pay?", "Payment", [
    "payment", "advance payment", "how to pay", "payment kaise", "booking amount", "deposit", "advance kitna",
  ]);
  policy("meeting_point", "Where is the meeting point?", "Meeting point", [
    "meeting point", "pickup point", "where do we meet", "kahan milna", "starting point", "pickup location",
  ]);
  policy("what_to_bring", "What should I bring?", "What to bring", [
    "what to bring", "what to carry", "packing list", "kya lana", "kya leke aana", "things to carry",
  ]);
  policy("weather", "What about the weather?", "Weather", ["weather", "weather policy", "mausam", "rain policy"]);

  add("hours", "What are your office hours?", has(op.office_hours) ? `Our office hours: ${clean(op.office_hours)}.` : null, [
    "office hours", "timings", "open time", "when are you open", "kab tak open", "working hours",
  ]);
  add("languages", "Which languages do you speak?", op.languages.length ? `We speak ${op.languages.map(clean).join(", ")}.` : null, [
    "languages", "speak hindi", "hindi mein baat", "language",
  ]);
  add("location", "Where are you located?", has(op.location) ? `We are based in ${clean(op.location)}.` : null, [
    "location", "where are you", "address", "office location", "kahan ho",
  ]);

  const offers = activeOffers(kb.offers, today);
  add(
    "offers",
    "Do you have any offers?",
    offers.length
      ? `Current offers:\n${offers.map((o) => `• ${clean(o.text)}${offerConditions(o) ? ` (${offerConditions(o)})` : ""}`).join("\n")}\nThe team confirms which offer applies to your booking.`
      : null,
    ["offers", "discount", "any discount", "deals", "offer chal raha", "coupon"],
  );
  return out;
}

/**
 * Everything the desk answers word for word, in priority order:
 * the owner's own FAQ (typed, or approved from customer questions), older taught answers,
 * then answers built from listing fields. Expired entries are left out.
 */
export async function deskFaqs(kb: OperatorKB, today: string): Promise<FaqEntry[]> {
  return [
    ...kb.faq.filter((f) => !f.expires_at || f.expires_at >= today).map((f) => ({ q: f.q, a: f.a, source: "listing" as const })),
    ...(await taughtAnswers(kb.operator.id)).map((q) => ({ q: q.question, a: q.answer!, source: "taught" as const })),
    ...listingFaqs(kb, today),
  ];
}
