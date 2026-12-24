import { test } from "node:test";
import assert from "node:assert/strict";
import { kb, activity } from "./fixture.ts";
import { listingFaqs } from "../src/lib/ai/faq-from-listing.ts";
import { matchFaq, type FaqEntry } from "../src/lib/ai/faq.ts";

// TEST FIXTURE values only (not operator data).
const TODAY = "2026-12-05";
const filled = () =>
  kb({
    activities: [
      activity({
        name: "Test Trip",
        price_inr: 1234,
        price_note: "per person",
        duration_days: 3,
        includes: ["Item A", "Item B"],
        excludes: ["Item C"],
        documents_needed: ["Doc X"],
      }),
    ],
    policies: { cancellation: "CANCEL-TEXT", weather: null, payment: "PAY-TEXT", refund: "REFUND-TEXT", what_to_bring: null, meeting_point: "MEET-TEXT" },
    offers: [
      { id: "o1", text: "OFFER-OLD", activity_ids: null, min_group_size: null, valid_from: null, valid_to: "2026-11-30" },
      { id: "o2", text: "OFFER-NOW", activity_ids: null, min_group_size: 4, valid_from: "2026-12-18", valid_to: "2026-12-25" },
    ],
  });
const ask = (msg: string, faqs: FaqEntry[]) => matchFaq(msg, faqs)?.key ?? null;

test("empty listing fields produce no FAQ answer (nothing invented)", () => {
  const keys = listingFaqs(kb(), TODAY).map((f) => f.key);
  for (const k of ["data:price", "data:includes", "data:cancellation", "data:refund", "data:hours", "data:offers", "data:documents"])
    assert.ok(!keys.includes(k), k);
});

test("answers quote the owner's values exactly", () => {
  const f = Object.fromEntries(listingFaqs(filled(), TODAY).map((x) => [x.key, x.a]));
  assert.equal(f["data:price"], "₹1,234 per person");
  assert.equal(f["data:duration"], "3 days");
  assert.equal(f["data:includes"], "Included: Item A, Item B.");
  assert.equal(f["data:cancellation"], "Cancellation policy: CANCEL-TEXT");
  assert.match(f["data:offers"], /OFFER-NOW \(groups of 4\+, trips from 2026-12-18 to 2026-12-25\)/);
  assert.doesNotMatch(f["data:offers"], /OFFER-OLD/); // ended
  assert.equal(f["data:weather"], undefined);
});

test("English and Hinglish phrasings find the right answer", () => {
  const faqs = listingFaqs(filled(), TODAY);
  assert.equal(ask("What is the price?", faqs), "data:price");
  assert.equal(ask("price kya hai", faqs), "data:price");
  assert.equal(ask("trip cost?", faqs), "data:price");
  assert.equal(ask("kitne din ka trip hai", faqs), "data:duration");
  assert.equal(ask("what's included", faqs), "data:includes");
  assert.equal(ask("cancellation policy?", faqs), "data:cancellation");
  assert.equal(ask("any discount?", faqs), "data:offers");
  assert.equal(ask("pickup point kahan hai", faqs), "data:meeting_point");
});

test("personal, safety and refund requests never get a canned answer", () => {
  const faqs = listingFaqs(filled(), TODAY);
  assert.equal(ask("price for my son?", faqs), null);
  assert.equal(ask("price for 6 people", faqs), null);
  assert.equal(ask("what is the age limit", faqs), null); // rules engine decides ages
  assert.equal(ask("I want a refund", faqs), null); // a person handles refund requests
  assert.equal(ask("refund policy?", faqs), "data:refund");
});

test("owner's own FAQ wins over an answer built from the listing", () => {
  const faqs: FaqEntry[] = [...listingFaqs(filled(), TODAY), { q: "What is the price?", a: "OWNER-PRICE", source: "listing" }];
  assert.equal(matchFaq("what is the price", faqs)?.a, "OWNER-PRICE");
});

test("two different answers that fit equally → ambiguous → AI answers", () => {
  const faqs: FaqEntry[] = [
    { q: "parking", a: "A", source: "listing" },
    { q: "parking", a: "B", source: "listing" },
  ];
  assert.equal(matchFaq("parking?", faqs), null);
});
