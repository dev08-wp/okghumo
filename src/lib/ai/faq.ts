// FAQ-first answering: common questions get an approved answer word for word,
// without calling the model (fast, free, and can't be reworded wrongly).
// Deliberately strict: when in doubt it returns null and the AI desk handles the message.

export interface FaqEntry {
  q: string;
  a: string;
  /**
   * "listing" = typed in the FAQ editor or approved by the owner from customer questions;
   * "taught" = owner's reply to a customer, marked "teach" (older flow);
   * "data" = built from the owner's own listing fields (faq-from-listing.ts), quoting them exactly.
   */
  source: "listing" | "taught" | "data";
  /** Other ways customers ask the same thing (English / Hinglish). */
  also?: string[];
  /** Stable id for usage counts, e.g. "data:price". Defaults to the question. */
  key?: string;
}

const STOP = new Set([
  "the", "and", "you", "your", "are", "for", "can", "there", "any", "what", "does", "have", "with", "will", "this", "that",
  "how", "please", "tell", "about", "know", "want", "need", "also", "from", "get", "give", "some", "much", "many", "our",
  "kya", "hai", "hain", "aap", "aapke", "mujhe", "batao", "bataiye", "kaise", "koi", "bhi", "kitna", "kitne", "milega", "hoga",
  "hello", "namaste", "sir", "madam", "bhai", "ji", "thanks", "thank",
]);
// Light stemming so "parking"/"park", "rooms"/"room" meet.
const stem = (w: string) => w.replace(/(ing|es|s)$/, "");
const words = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .split(/[^a-z0-9ऀ-ॿ]+/)
      .filter((w) => w.length > 2 && !STOP.has(w))
      .map(stem),
  );

/** Words that mean the customer is asking about a specific person or group: rules decide those, not an FAQ. */
const PERSONAL = /\b(\d+|my|meri|mera|mere|son|daughter|beta|beti|wife|husband|pregnan\w*|heart|surgery|injury|asthma|weight|kg|age|years? old|saal)\b/i;

/** How well one way of asking matches the message; 0 = not the same question. */
function score(M: Set<string>, phrasing: string): number {
  const Q = words(phrasing);
  if (Q.size === 0) return 0;
  const shared = [...Q].filter((w) => M.has(w)).length;
  const coverQ = shared / Q.size; // how much of the FAQ question the message covers
  const coverM = shared / M.size; // how much of the message is about this FAQ
  if (coverQ < 0.75 || coverM < 0.5) return 0;
  if (Q.size > 1 && shared < 2) return 0;
  return coverQ + coverM;
}

/** Owner-approved answers beat answers built from listing fields. */
const TIER: Record<FaqEntry["source"], number> = { listing: 0, taught: 0, data: 1 };

/**
 * Returns the approved answer when the message is clearly the same question, else null.
 * Rules: the message must be short and general (no numbers, no "my son…"), and it must contain
 * nearly all of the key words of one way of asking. If two different answers fit equally well,
 * it's ambiguous and the AI answers instead.
 */
export function matchFaq(message: string, faqs: FaqEntry[]): FaqEntry | null {
  const m = message.trim();
  if (!m || m.length > 160 || PERSONAL.test(m)) return null;
  // Two questions in one message → let the AI answer both.
  if ((m.match(/\?/g) ?? []).length > 1) return null;
  const M = words(m);
  if (M.size === 0) return null;
  for (const tier of [0, 1]) {
    const scored = faqs
      .filter((f) => TIER[f.source] === tier)
      .map((f) => ({ f, s: Math.max(...[f.q, ...(f.also ?? [])].map((p) => score(M, p))) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s);
    if (!scored.length) continue;
    if (scored.length > 1 && scored[1].s === scored[0].s && scored[1].f.a !== scored[0].f.a) return null;
    return scored[0].f;
  }
  return null;
}

export const faqKey = (f: FaqEntry) => f.key ?? f.q;
