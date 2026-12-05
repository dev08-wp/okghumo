// Writes docs/FAQ.md: the exact answers the WhatsApp desk sends word for word, per operator.
//   npm run faq
// Nothing is typed by hand here: each answer is either the owner's own FAQ (typed in Listings, or
// approved from customer questions on Today) or quotes a field the owner filled in Listings.
// Empty fields produce no answer, so those questions go to the AI desk, which says it doesn't know.
// Reads the local files (data/operators/*.json). On a deployed app, see Today → "FAQ document".
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { deskFaqs } from "../src/lib/ai/faq-from-listing.ts";
import type { OperatorKB } from "../src/lib/kb/types.ts";

const dir = path.join(process.cwd(), "data", "operators");
const today = new Date().toISOString().slice(0, 10);
const FROM = { listing: "Owner's FAQ", taught: "Owner's taught answer", data: "From the listing" } as const;
const quote = (s: string) => s.split("\n").map((l) => `> ${l}`).join("\n");

const parts = [
  "# FAQ document (generated)",
  "",
  `Generated ${today} by \`npm run faq\`. **Don't edit this file**: change Listings (or approve answers on Today) and run it again.`,
  "The WhatsApp desk sends these answers word for word, without AI, when a customer's message clearly asks the same thing.",
  "Personal questions (ages, weights, health, \"my son…\", numbers) never get a canned answer: the rules engine and the AI desk handle those.",
  "",
];
for (const f of readdirSync(dir).filter((x) => x.endsWith(".json")).sort()) {
  const kb = JSON.parse(readFileSync(path.join(dir, f), "utf8")) as OperatorKB;
  const faqs = await deskFaqs(kb, today);
  parts.push(`## ${kb.operator.name} (\`${kb.operator.id}\`)`, "");
  if (!faqs.length) parts.push("_No answers yet: the listing is empty. Every question goes to the AI desk._", "");
  for (const q of faqs) {
    parts.push(`### ${q.q}`, `_${FROM[q.source]}_${q.also?.length ? ` · also matches: ${q.also.map((a) => `"${a}"`).join(", ")}` : ""}`, "", quote(q.a), "");
  }
}
writeFileSync(path.join(process.cwd(), "docs", "FAQ.md"), parts.join("\n"));
console.log(`docs/FAQ.md written (${parts.filter((p) => p.startsWith("### ")).length} answers).`);
