import { test } from "node:test";
import assert from "node:assert/strict";
import { matchFaq, type FaqEntry } from "../src/lib/ai/faq.ts";

// Test-only FAQ entries (not operator data).
const FAQ: FaqEntry[] = [
  { q: "Is there parking near the start point?", a: "ANSWER-PARKING", source: "listing" },
  { q: "Do you give GoPro videos?", a: "ANSWER-GOPRO", source: "taught" },
  { q: "What is the cancellation policy?", a: "ANSWER-CANCEL", source: "listing" },
];

test("same question in other words gets the approved answer", () => {
  assert.equal(matchFaq("parking available near start point?", FAQ)?.a, "ANSWER-PARKING");
  assert.equal(matchFaq("Do you give gopro video", FAQ)?.a, "ANSWER-GOPRO");
});

test("unrelated question goes to the AI", () => {
  assert.equal(matchFaq("Do you have rafting on Sunday?", FAQ), null);
});

test("personal or numeric questions are never answered from FAQ", () => {
  assert.equal(matchFaq("my son is 14, cancellation policy?", FAQ), null);
  assert.equal(matchFaq("cancellation policy for 6 people", FAQ), null);
});

test("partial overlap is not enough", () => {
  // Shares only "point" with the parking FAQ.
  assert.equal(matchFaq("what is the meeting point", FAQ), null);
});

test("two questions in one message go to the AI", () => {
  assert.equal(matchFaq("Is there parking near the start point? And what about lunch?", FAQ), null);
});
