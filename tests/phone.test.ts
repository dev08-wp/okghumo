import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizePhone, sameSecret, waLink } from "../src/lib/phone.ts";

// Made-up numbers only (Indian mobiles never start with 1).
test("call-log, notification and typed formats become one id", () => {
  for (const raw of ["1230012345", "12300 12345", "+91 12300 12345", "123001-2345", "01230012345", "0091 1230012345"])
    assert.equal(normalizePhone(raw, "91"), "911230012345", raw);
});

test("contact names are not numbers", () => {
  assert.equal(normalizePhone("Ravi Bhaiya", "91"), null);
  assert.equal(normalizePhone("", "91"), null);
});

test("other countries with + keep their own code", () => {
  assert.equal(normalizePhone("+44 0000 000000", "91"), "440000000000");
});

test("wa.me link carries the text", () => {
  assert.equal(waLink("910000012345", "Hi there"), "https://wa.me/910000012345?text=Hi%20there");
});

test("secret compare", () => {
  assert.ok(sameSecret("abc123", "abc123"));
  assert.ok(!sameSecret("abc124", "abc123"));
  assert.ok(!sameSecret(null, "abc123"));
  assert.ok(!sameSecret("x", undefined));
});
