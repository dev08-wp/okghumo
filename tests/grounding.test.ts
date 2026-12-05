import { test } from "node:test";
import assert from "node:assert/strict";
import { checkGrounding } from "../src/lib/ai/grounding.ts";

test("number from a tool result passes", () => {
  assert.ok(checkGrounding("It costs ₹1500 per person.", ['{"price_inr":1500}']).ok);
});

test("invented number is blocked", () => {
  const r = checkGrounding("It costs ₹1999.", ['{"price_inr":null}']);
  assert.equal(r.ok, false);
});

test("time 10:00 in tool grounds '10 am' in reply", () => {
  assert.ok(checkGrounding("We have a slot at 10 am.", ['{"start":"2026-12-12T10:00"}']).ok);
});

test("customer's own number is allowed (group of 9)", () => {
  assert.ok(checkGrounding("Got it, 9 people.", ["we are now 9 people"]).ok);
});

test("'confirmed' is banned, 'not confirmed yet' is fine", () => {
  assert.equal(checkGrounding("Your booking is confirmed!", []).ok, false);
  assert.ok(checkGrounding("Seats are held, not confirmed yet.", []).ok);
});
