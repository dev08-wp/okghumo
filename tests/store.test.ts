import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { kb } from "./fixture.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rush-store-"));
process.env.STORE_FILE = path.join(dir, "store.json");
const store = await import("../src/lib/store/index.ts");

const K = kb();
const OP = K.operator.id;
const slot = (id: string) => K.slots.find((s) => s.id === id)!;

beforeEach(() => fs.rmSync(process.env.STORE_FILE!, { force: true }));

test("hold takes seats; same customer re-holding replaces (group 6 → 9 is one hold)", async () => {
  await store.getOrCreateCustomer(OP, "c1");
  assert.ok((await store.createHold(OP, slot("s10"), "c1", 6, 30)).ok);
  assert.equal((await store.slotLive(OP, slot("s10"))).seats_left, 2); // 10 - 2 booked - 6
  assert.ok((await store.createHold(OP, slot("s10"), "c1", 8, 30)).ok);
  assert.equal((await store.slotLive(OP, slot("s10"))).seats_left, 0);
  assert.equal((await store.dashboard(K)).holds.length, 1);
});

test("can't hold more seats than left, including outside bookings", async () => {
  await store.addExternalBooking(OP, slot("s16"), 3);
  const r = await store.createHold(OP, slot("s16"), "c1", 2, 30);
  assert.equal(r.ok, false);
  assert.equal(!r.ok && r.seats_left, 1);
});

test("expired hold frees seats and the customer becomes 'lost'", async () => {
  const c = await store.getOrCreateCustomer(OP, "c1");
  await store.createHold(OP, slot("s14"), "c1", 4, 30);
  const later = new Date(Date.now() + 31 * 60_000);
  const holds = (await store.dashboard(K)).holds;
  assert.equal(store.holdState(holds[0], later), "expired");
  assert.equal(store.customerStage(c, holds, K, later), "lost");
});

test("confirmed hold never expires and stage is 'confirmed'", async () => {
  const c = await store.getOrCreateCustomer(OP, "c1");
  const r = await store.createHold(OP, slot("s14"), "c1", 2, 30);
  assert.ok(r.ok);
  if (r.ok) await store.setHoldStatus(OP, r.hold.id, "confirmed");
  const holds = (await store.dashboard(K)).holds;
  assert.equal(store.customerStage(c, holds, K, new Date("2026-12-01")), "confirmed");
});

test("memory keeps change history", async () => {
  await store.getOrCreateCustomer(OP, "c1");
  await store.updateCustomer(OP, "c1", { group_size: 6 });
  const c = await store.updateCustomer(OP, "c1", { group_size: 9 });
  assert.deepEqual(c.history.map((h) => [h.from, h.to]), [[null, 6], [6, 9]]);
});

test("cancel slot → holds cancelled + reschedule draft with REAL open slots only", async () => {
  await store.getOrCreateCustomer(OP, "c1");
  await store.createHold(OP, slot("s10"), "c1", 5, 30);
  const r = await store.cancelSlot(K, "s10", "river high");
  assert.equal(r.affected, 1);
  assert.match(r.drafts[0].text, /2026-12-12 14:00/); // 10 seats free
  assert.doesNotMatch(r.drafts[0].text, /16:00/); // only 4 seats, group of 5
  assert.equal(r.drafts[0].status, "draft"); // owner presses send
  assert.equal((await store.slotLive(OP, slot("s10"))).status, "cancelled");
});

test("teach: answers every similar question and the AI may use it; customer_only does not teach", async () => {
  await store.addOpenQuestion(OP, "c1", "Is there parking near the office?");
  const q2 = await store.addOpenQuestion(OP, "c2", "is there any parking");
  await store.addOpenQuestion(OP, "c3", "Can I bring my dog?");
  const groups = await store.questionGroups(OP);
  assert.equal(groups[0].count, 2);

  await store.answerQuestion(OP, q2.id, "Answer from owner", "teach", null);
  assert.equal((await store.taughtAnswers(OP)).length, 1);
  assert.equal((await store.questionGroups(OP)).length, 1); // only the dog question left

  const dog = (await store.questionGroups(OP))[0].questions[0];
  await store.answerQuestion(OP, dog.id, "Owner reply", "customer_only", null);
  assert.equal((await store.taughtAnswers(OP)).length, 1);
});

test("taught answer stops being used after it expires", async () => {
  const q = await store.addOpenQuestion(OP, "c1", "Is the river open today?");
  await store.answerQuestion(OP, q.id, "Owner reply", "teach", "2026-01-01T00:00:00Z");
  assert.equal((await store.taughtAnswers(OP, new Date("2026-06-01"))).length, 0);
});

test("missed call → WhatsApp message goes out at once and the chat thread includes owner replies", async () => {
  const { text } = await store.logMissedCall(K, "0000000001");
  assert.match(text, /missed your call/);
  await store.appendTurns(OP, "0000000001", "whatsapp", [{ at: new Date().toISOString(), role: "customer", text: "hi" }]);
  await store.addOutbox(OP, "0000000001", "owner says hello", "test", "sent");
  const thread = await store.whatsappThread(OP, "0000000001");
  assert.deepEqual(thread.map((t) => t.kind), ["auto", "customer", "owner"]);
  const d = await store.dashboard(K);
  assert.equal(d.counts.missed_calls, 1);
  assert.equal(d.missedCalls[0].replied, true);
});

test("real missed call: one message per 30 minutes, desk replies only to recent callers, owner can take over", async () => {
  const first = await store.logMissedCall(K, "910000000002", "phone");
  assert.ok(first.text);
  const again = await store.logMissedCall(K, "910000000002", "phone");
  assert.equal(again.text, null);
  assert.equal(again.repeat, true);
  assert.ok(await store.activeMissedCall(OP, "910000000002"));
  assert.equal(await store.activeMissedCall(OP, "910000000099"), null); // never called: no auto-reply
  await store.setBotPaused(OP, "910000000002", true);
  assert.equal((await store.activeMissedCall(OP, "910000000002"))?.botPaused, true);
});
