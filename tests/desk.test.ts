import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { kb } from "./fixture.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rush-desk-"));
process.env.STORE_FILE = path.join(dir, "store.json");
const store = await import("../src/lib/store/index.ts");
const desk = await import("../src/lib/ai/desk.ts");

// TEST FIXTURE values only. Made-up numbers.
const K = kb({ settings: { ...kb().settings, callback_promise: "PROMISE-TEXT" }, operator: { ...kb().operator, office_hours: "HOURS-TEXT" } });
const OP = K.operator.id;
const BEFORE_SLOTS = new Date("2026-12-01T00:00:00Z");
const slot = (id: string) => K.slots.find((s) => s.id === id)!;
const reply = (customerId: string, text: string, previous: string | null) =>
  desk.deskReply({ kb: K, customerId, channel: "whatsapp", text, previous, now: BEFORE_SLOTS });

beforeEach(() => fs.rmSync(process.env.STORE_FILE!, { force: true }));

test("new caller: welcome + trips + 'reply 0', no booking menu", async () => {
  const m = await desk.firstMessage(K, "0000000011", BEFORE_SLOTS);
  assert.match(m, /Trips: Test Rafting/);
  assert.ok(m.includes(desk.MENU_PERSON));
  assert.ok(!m.includes(desk.MENU_BOOKING));
});

test("caller with a booking: sees it and gets the 1 / 2 / 0 menu", async () => {
  await store.updateCustomer(OP, "0000000012", {}).catch(() => {});
  await store.getOrCreateCustomer(OP, "0000000012");
  await store.updateCustomer(OP, "0000000012", { name: "Asha" });
  assert.ok((await store.createHold(OP, slot("s10"), "0000000012", 3, 30)).ok);
  const m = await desk.firstMessage(K, "0000000012", BEFORE_SLOTS);
  assert.match(m, /^Hi Asha!/);
  assert.match(m, /Test Rafting, 12 Dec, 10:00 am, 3 seats \(held, not yet confirmed\)/);
  assert.ok(m.includes(desk.MENU_BOOKING) && m.includes(desk.MENU_NEW) && m.includes(desk.MENU_PERSON));

  const one = await reply("0000000012", "1", m);
  assert.match(one!.reply, /3 seats/);
  const two = await reply("0000000012", "2", m);
  assert.match(two!.reply, /Which one, which date, and how many people/);
});

test("returning customer without a booking is welcomed back", async () => {
  await store.appendTurns(OP, "0000000013", "whatsapp", [{ at: new Date().toISOString(), role: "customer", text: "hi" }]);
  assert.match(await desk.firstMessage(K, "0000000013", BEFORE_SLOTS), /Welcome back/);
});

test("'1' or '2' outside the menu is left to the FAQ / AI (e.g. a group size)", async () => {
  assert.equal(await reply("0000000014", "2", "How many people are coming?"), null);
  assert.equal(await reply("0000000014", "1", null), null);
});

test("'0' or 'talk to a person' opens ONE ticket with a number; repeats add to it", async () => {
  const a = await reply("0000000015", "0", "anything");
  assert.equal(a!.ticket!.label, "T-0001");
  assert.ok(a!.ticket!.isNew);
  assert.match(a!.reply, /T-0001/);
  assert.match(a!.reply, /PROMISE-TEXT/);
  assert.match(a!.reply, /HOURS-TEXT/);
  const b = await reply("0000000015", "mujhe kisi insaan se baat karni hai", null);
  assert.equal(b!.ticket!.label, "T-0001");
  assert.equal(b!.ticket!.isNew, false);
  const t = await store.customerTickets(OP, "0000000015");
  assert.equal(t.length, 1);
  assert.match(t[0].reason, /insaan/);
});

test("a bare '0' answering the desk's question is not a ticket", async () => {
  assert.equal(await reply("0000000016", "0", "How many children under 5?"), null);
});

test("asking for a person: English and Hinglish", () => {
  for (const s of ["0", "can I talk to a person", "connect me with your team", "customer care number?", "please call me back", "owner se baat karao"])
    assert.ok(desk.wantsPerson(s), s);
  for (const s of ["what is the price", "is the owner coming on the trip?", "10"]) assert.ok(!desk.wantsPerson(s), s);
});

test("closing a ticket sends the owner's note to the customer", async () => {
  const { ticket } = await store.openTicket(OP, "0000000017", "handover", "help", "normal");
  await store.resolveTicket(OP, ticket.id, "NOTE-TEXT");
  const thread = await store.whatsappThread(OP, "0000000017");
  assert.match(thread.at(-1)!.text, /Update on your ticket T-\d{4}: NOTE-TEXT/);
  assert.equal((await store.dashboard(K)).desk.tickets_resolved, 1);
});

test("nobody left behind: unanswered message, silent missed caller, overdue ticket, old question", async () => {
  const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
  await store.appendTurns(OP, "c-wait", "whatsapp", [{ at: hoursAgo(1), role: "customer", text: "hello?" }]);
  await store.logMissedCall(K, "0000000018");
  await store.openTicket(OP, "c-ticket", "handover", "help", "urgent");
  await store.addOpenQuestion(OP, "c-q", "Is there parking?");
  const later = new Date(Date.now() + 3 * 3_600_000);
  const why = store.leftBehind(JSON.parse(fs.readFileSync(process.env.STORE_FILE!, "utf8")), OP, later).map((x) => `${x.why}:${x.customerId}`);
  assert.ok(why.includes("waiting_for_us:c-wait"), why.join());
  assert.ok(why.includes("never_replied:0000000018"), why.join());
  assert.ok(why.includes("ticket_overdue:c-ticket"), why.join());
  assert.ok(why.includes("question_waiting:c-q"), why.join());
  // The silent caller's first message was sent (assistant turn), so they're not "waiting for us".
  assert.ok(!why.includes("waiting_for_us:0000000018"));
});

test("an answer added to the FAQ document isn't also kept as a separate taught answer", async () => {
  const q = await store.addOpenQuestion(OP, "c1", "Is there parking?");
  await store.answerQuestion(OP, q.id, "Owner reply", "faq", null);
  assert.equal((await store.taughtAnswers(OP)).length, 0);
});

test("refund requests and complaints always open a ticket; a refund-POLICY question doesn't", async () => {
  const r = await reply("0000000019", "I want a refund for my booking", null);
  assert.match(r!.reply, /T-\d{4}/);
  const c = await reply("0000000020", "this is a fraud, I will go to consumer court", null);
  assert.equal((await store.customerTickets(OP, "0000000020"))[0].urgency, "urgent");
  assert.ok(c!.ticket);
  assert.equal(await reply("0000000021", "what is the refund policy?", null), null);
  assert.equal(desk.needsPersonForIssue("paisa wapas chahiye"), true);
});
