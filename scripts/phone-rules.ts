// Writes docs/PHONE_ONLY.md: set up the WhatsApp desk on an Android phone with NO server.
//   npm run phone-rules                 (first operator)    OPERATOR=concept-trip-operator npm run phone-rules
// MacroDroid sends the welcome after a missed call; AutoResponder answers from rules typed into the
// app itself. Every reply text comes from the FAQ document (owner's FAQ + listing fields) or the
// owner's own settings, exactly like the full app. Nothing here is made up.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { listingFaqs } from "../src/lib/ai/faq-from-listing.ts";
import type { OperatorKB } from "../src/lib/kb/types.ts";

// Read nothing from the app's runtime store: the phone has no records, so everyone is a new caller.
process.env.STORE_FILE = path.join(os.tmpdir(), `phone-rules-${process.pid}.json`);
const { firstMessage } = await import("../src/lib/ai/desk.ts");

const dir = path.join(process.cwd(), "data", "operators");
const id = process.env.OPERATOR ?? readdirSync(dir).filter((f) => f.endsWith(".json")).sort()[0].replace(/\.json$/, "");
const kb = JSON.parse(readFileSync(path.join(dir, `${id}.json`), "utf8")) as OperatorKB;
const today = new Date().toISOString().slice(0, 10);

const welcome = await firstMessage(kb, "phone-rules-new-caller");
const promise = kb.settings.callback_promise?.trim().replace(/[\s.]+$/, "");
const hours = kb.operator.office_hours?.trim();
const personReply = [
  "Thanks! I've passed this to our team.",
  promise ? `${promise}.` : "A person from our team will get back to you.",
  hours ? `Office hours: ${hours}.` : null,
]
  .filter(Boolean)
  .join("\n");
const fallback = "Thanks for your message! I don't have a ready answer for that, so the owner will reply here soon. Reply 0 to talk to a person.";
const faqs = [
  ...kb.faq.filter((f) => !f.expires_at || f.expires_at >= today).map((f) => ({ q: f.q, a: f.a, also: [] as string[] })),
  ...listingFaqs(kb, today).map((f) => ({ q: f.q, a: f.a, also: f.also ?? [] })),
];
const phrases = (q: string, also: string[]) => [...new Set([q.replace(/\?$/, "").toLowerCase(), ...also])];
const block = (s: string) => "```text\n" + s + "\n```";

const out = `# WhatsApp desk on the phone only (no server, no website)

Generated ${today} by \`npm run phone-rules\` for **${kb.operator.name}**. Change your answers in the app's Listings (or the JSON file) and run it again; don't edit this file.

**What this does:** after a missed call your phone sends a WhatsApp welcome, and AutoResponder answers common questions from the rules below. **What it can't do** (that needs the full app): recognise returning customers or bookings, ticket numbers, the owner screen, adding new answers with approval, and AI.

> Use a spare SIM with its own WhatsApp, not your main number. Automatic WhatsApp replies from a normal account break WhatsApp's rules, so the number could be blocked.
> Real phone numbers break the hackathon's "no real phone numbers" rule: ask your mentor before demoing.

## Part 1. The welcome message after a missed call (MacroDroid)

1. Install **MacroDroid** from the Play Store. Allow it to see calls and notifications when it asks.
2. Tap **Add Macro**.
3. **Trigger:** Call / SMS → **Call Missed** → choose **Non-contacts** (so friends and family get nothing).
4. **Action:** **Open Website / URL**, and paste this as the address (it already contains the welcome text):

${block(`https://wa.me/{call_number}?text=${encodeURIComponent(welcome)}`)}

   If MacroDroid shows \`{call_number}\` differently on your phone, pick it from the **[...]** magic-text button instead of typing it.
5. **Action:** **Wait** → 2 seconds.
6. **Action:** **UI Interaction** → **Click** → use **Identify** while a WhatsApp chat with typed text is open, and tap WhatsApp's **Send** button. (Skip steps 5–6 if they don't work on your phone; then you tap Send yourself.)
7. Name the macro "Missed call welcome" and save it.

The welcome the customer gets:

${block(welcome)}

**If WhatsApp says the number isn't on WhatsApp:** the caller's number came without the country code (e.g. \`98…\` instead of \`9198…\`). In MacroDroid, before step 4, add **Variables → Text manipulation** to remove the \`+\` and, for 10-digit numbers, put \`91\` in front.

## Part 2. Answers to customers' messages (AutoResponder for WhatsApp)

1. Install **AutoResponder for WhatsApp** from the Play Store. Allow **notification access**, and keep WhatsApp notifications **on**.
2. Create the rules below **in this order** (the first rule that matches wins). For each rule:
   - **Received message:** choose **Contains** (for rule 1, **Exact**), and enter the phrases. If your version accepts several phrases separated by \`//\`, paste the line as it is; otherwise make one rule per phrase with the same reply.
   - **Reply message:** paste the reply exactly.
   - Turn **groups off**. If your version lets a rule ignore your saved contacts, turn that on.
3. Send AutoResponder's own **test message** to check a rule replies.

### Rule 1: "0" → a person
Received message (**Exact**):
${block("0")}
Reply:
${block(personReply)}

### Rule 2: asks for a person, a refund or complains → a person
Received message (**Contains**):
${block(["talk to a person", "customer care", "customer service", "call me", "call back", "insaan", "baat karni hai", "baat karao", "refund chahiye", "money back", "paisa wapas", "complaint", "complain", "fraud"].join("//"))}
Reply:
${block(personReply)}

${faqs
  .map(
    (f, i) => `### Rule ${i + 3}: ${f.q}
Received message (**Contains**):
${block(phrases(f.q, f.also).join("//"))}
Reply:
${block(f.a)}`,
  )
  .join("\n\n")}

### Rule ${faqs.length + 3} (last): everything else
Received message: **All messages** (the star / "all" option).
Reply:
${block(fallback)}

Then answer those yourself in WhatsApp, as soon as you can.

## Part 3. Test with a second phone (number not saved on this phone)

| Do on the second phone | You should get |
|---|---|
| Call this phone, don't answer | The welcome message on WhatsApp within seconds |
| Send "price kya hai" | The price answer above |
| Send "0" | The "passed this to our team" reply |
| Send something not covered | The "owner will reply" message |

## Good to know

- AutoResponder only checks if the words appear. "Price for my son" still gets the price answer, and health or age questions get the "owner will reply" message. The full app is stricter: personal and safety questions always go to a person or to the rules.
- A short phrase like "cost" or "payment" can match a message that's about something else. If that happens, delete that phrase from the rule.
- The app keeps no record here. Your WhatsApp chats are the record: reply to anything the rules didn't answer.
`;
writeFileSync(path.join(process.cwd(), "docs", "PHONE_ONLY.md"), out);
console.log(`docs/PHONE_ONLY.md written for ${kb.operator.name}: ${faqs.length + 3} rules.`);
