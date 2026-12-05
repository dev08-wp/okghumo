import { z } from "zod";

/**
 * Operator knowledge base schema.
 *
 * RULE: `null` means "the operator has not told us". The assistant must treat it as UNKNOWN,
 * never as "no limit" or "allowed". To express "no limit", the operator writes an explicit value.
 */

const nullableNumber = z.number().nullable();
const nullableString = z.string().nullable();

export const ActivityRulesSchema = z.object({
  min_age: nullableNumber,
  max_age: nullableNumber,
  /** Under this age a parent/guardian must be present. null = unknown. */
  guardian_required_under: nullableNumber,
  min_weight_kg: nullableNumber,
  max_weight_kg: nullableNumber,
  /** Conditions that are a hard NO (e.g. "pregnancy"). Lowercase keywords. */
  blocked_conditions: z.array(z.string()),
  /** If the customer mentions ANY health condition, should a human always decide? Default true. */
  escalate_any_health_condition: z.boolean(),
});

export const ActivitySchema = z.object({
  id: z.string(),
  name: z.string(),
  description: nullableString,
  price_inr: nullableNumber,
  price_note: nullableString,
  duration_min: nullableNumber,
  includes: z.array(z.string()).nullable(),
  rules: ActivityRulesSchema,
});

export const SlotSchema = z.object({
  id: z.string(),
  activity_id: z.string(),
  /** ISO local datetime, e.g. 2026-12-12T10:00 */
  start: z.string(),
  capacity: z.number().int().nonnegative(),
  /** Seats already booked outside the assistant (from OkGhumo / walk-ins). */
  booked: z.number().int().nonnegative(),
  status: z.enum(["open", "cancelled"]),
});

export const FaqSchema = z.object({
  q: z.string(),
  a: z.string(),
  approved_by: z.string(),
});

export const OperatorKBSchema = z.object({
  _concept: z.literal(true).describe("Every operator in this repo is made up, per the ground rules."),
  operator: z.object({
    id: z.string(),
    name: z.string(),
    location: nullableString,
    languages: z.array(z.string()),
    office_hours: nullableString,
    owner_name: nullableString,
  }),
  activities: z.array(ActivitySchema),
  slots: z.array(SlotSchema),
  policies: z.object({
    cancellation: nullableString,
    weather: nullableString,
    payment: nullableString,
    refund: nullableString,
    what_to_bring: nullableString,
    meeting_point: nullableString,
  }),
  faq: z.array(FaqSchema),
  sales_rules: z.object({
    /** Questions to ask to qualify a lead, in order. */
    qualify: z.array(z.string()),
    /** Offers the AI may mention. Empty = no offers at all. */
    allowed_offers: z.array(z.string()),
  }),
});

export type ActivityRules = z.infer<typeof ActivityRulesSchema>;
export type Activity = z.infer<typeof ActivitySchema>;
export type Slot = z.infer<typeof SlotSchema>;
export type OperatorKB = z.infer<typeof OperatorKBSchema>;
