import type { Offer } from "../kb/types";

/**
 * Decides in code which offers apply. The AI may only mention offers returned as `applies`.
 * Missing info (group size / date) → the offer is "needs_info", never assumed.
 */
export interface OfferCheck {
  id: string;
  text: string;
  status: "applies" | "does_not_apply" | "needs_info";
  why: string;
}

export function checkOffers(
  offers: Offer[],
  q: { activity_id: string; group_size: number | null; date: string | null },
): OfferCheck[] {
  return offers
    .filter((o) => !o.activity_ids || o.activity_ids.includes(q.activity_id))
    .map((o): OfferCheck => {
      const base = { id: o.id, text: o.text };
      if (o.min_group_size !== null) {
        if (q.group_size === null) return { ...base, status: "needs_info", why: "need group size" };
        if (q.group_size < o.min_group_size)
          return { ...base, status: "does_not_apply", why: `needs a group of ${o.min_group_size}+` };
      }
      if (o.valid_from || o.valid_to) {
        if (!q.date) return { ...base, status: "needs_info", why: "need the date" };
        if (o.valid_from && q.date < o.valid_from) return { ...base, status: "does_not_apply", why: `starts ${o.valid_from}` };
        if (o.valid_to && q.date > o.valid_to) return { ...base, status: "does_not_apply", why: `ended ${o.valid_to}` };
      }
      return { ...base, status: "applies", why: "all conditions met" };
    });
}

/** Offers that haven't ended by `today` (ISO date). Their other conditions are checked per booking. */
export function activeOffers(offers: Offer[], today: string): Offer[] {
  return offers.filter((o) => o.text.trim() && (!o.valid_to || o.valid_to >= today));
}

/** Plain conditions of an offer, from its own fields, for showing it to customers. */
export function offerConditions(o: Offer): string {
  const c: string[] = [];
  if (o.min_group_size !== null) c.push(`groups of ${o.min_group_size}+`);
  if (o.valid_from && o.valid_to) c.push(`trips from ${o.valid_from} to ${o.valid_to}`);
  else if (o.valid_from) c.push(`trips from ${o.valid_from}`);
  else if (o.valid_to) c.push(`trips till ${o.valid_to}`);
  return c.join(", ");
}
