/**
 * Last line of defence: block replies that state numbers nobody gave us,
 * or words that promise things the AI can't promise.
 *
 * It's deliberately simple and strict. A false block costs one safe fallback reply;
 * a false pass could mean a made-up price.
 */

const BANNED = [
  /\bconfirmed\b/i,
  /\bguarantee(d)?\b/i,
  /\b100\s*%\s*safe\b/i,
  /\bcompletely safe\b/i,
  /\bno risk\b/i,
  /\bpakka\b/i,
];

function numbers(text: string): string[] {
  return (text.match(/\d+(?:[.,:]\d+)*/g) ?? []).map((n) => n.replace(/,/g, ""));
}

/** Split times like 10:00 into 10 and 00 so "10 am" is grounded by "10:00". */
function expand(nums: string[]): Set<string> {
  const out = new Set<string>();
  for (const n of nums) {
    out.add(n);
    for (const part of n.split(/[.:]/)) out.add(String(Number(part)));
  }
  return out;
}

export interface GroundingResult {
  ok: boolean;
  problems: string[];
}

/**
 * @param reply  the assistant's text
 * @param evidence  tool outputs + customer messages from this conversation
 */
export function checkGrounding(reply: string, evidence: string[]): GroundingResult {
  const problems: string[] = [];
  const allowed = expand(evidence.flatMap(numbers));
  for (const n of numbers(reply)) {
    const parts = [n, ...n.split(/[.:]/).map((p) => String(Number(p)))];
    if (!parts.some((p) => allowed.has(p))) problems.push(`ungrounded number: ${n}`);
  }
  for (const re of BANNED) {
    // "not confirmed" / "isn't confirmed yet" is fine.
    const m = reply.match(re);
    if (m && !/\b(not|n't|nahi|nahin)\s+(yet\s+)?\S*$/i.test(reply.slice(0, m.index).slice(-25)))
      problems.push(`banned phrase: ${m[0]}`);
  }
  return { ok: problems.length === 0, problems };
}

export const SAFE_FALLBACK =
  "Sorry, I want to be sure I give you the right information. I've passed your question to the team and someone will get back to you shortly.";
