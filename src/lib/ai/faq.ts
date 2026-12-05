// FAQ-first answering: common questions get the owner's approved answer word for word,
// without calling the model (fast, free, and can't be reworded wrongly).
// Deliberately strict: when in doubt it returns null and the AI desk handles the message.

export interface FaqEntry {
  q: string;
  a: string;
  /** "listing" = typed in the FAQ editor; "taught" = owner's reply to a customer, marked "teach". */
  source: "listing" | "taught";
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

/**
 * Returns the approved answer when the message is clearly the same question, else null.
 * Rules: the message must be short and general (no numbers, no "my son…"), and it must contain
 * nearly all of the FAQ question's key words.
 */
export function matchFaq(message: string, faqs: FaqEntry[]): FaqEntry | null {
  const m = message.trim();
  if (!m || m.length > 160 || PERSONAL.test(m)) return null;
  // Two questions in one message → let the AI answer both.
  if ((m.match(/\?/g) ?? []).length > 1) return null;
  const M = words(m);
  if (M.size === 0) return null;
  let best: { f: FaqEntry; score: number } | null = null;
  for (const f of faqs) {
    const Q = words(f.q);
    if (Q.size === 0) continue;
    const shared = [...Q].filter((w) => M.has(w)).length;
    const coverQ = shared / Q.size; // how much of the FAQ question the message covers
    const coverM = shared / M.size; // how much of the message is about this FAQ
    if (coverQ < 0.75 || coverM < 0.5) continue;
    if (Q.size > 1 && shared < 2) continue;
    const score = coverQ + coverM;
    if (!best || score > best.score) best = { f, score };
  }
  return best?.f ?? null;
}
