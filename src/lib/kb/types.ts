import { z } from "zod";

/**
 * Operator knowledge base schema (one JSON per operator in data/operators/).
 *
 * RULE: `null` means "the operator has not decided / told us". The assistant must treat it as
 * UNKNOWN, never as "no limit" or "allowed". To express "no limit", write an explicit value.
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
  /** Conditions that are a hard NO (e.g. "pregnan"). Lowercase keywords. */
  blocked_conditions: z.array(z.string()),
  /** If the customer mentions ANY health condition, a human decides. Keep true. */
  escalate_any_health_condition: z.boolean(),
});

/** One day of a multi-day trip. */
export const ItineraryDaySchema = z.object({
  day: z.number().int().positive(),
  title: nullableString,
  stay: z
    .object({
      name: nullableString,
      /** e.g. hotel / camp / homestay / houseboat */
      type: nullableString,
      room: nullableString,
    })
    .nullable(),
  /** Meals included that day, e.g. ["breakfast", "dinner"]. null = not decided. */
  meals: z.array(z.string()).nullable(),
  /** veg / non-veg / jain options, as the operator writes them. */
  food_note: nullableString,
  activities: z.array(z.string()),
});

export const MediaSchema = z.object({
  kind: z.enum(["image", "video"]),
  url: z.string(),
  caption: nullableString,
});

export const ActivitySchema = z.object({
  id: z.string(),
  type: z.enum(["day_activity", "multi_day_trip"]),
  name: z.string(),
  description: nullableString,
  location: nullableString,
  route: z.object({ from: nullableString, to: nullableString }).nullable(),
  price_inr: nullableNumber,
  /** e.g. "per person" */
  price_note: nullableString,
  duration_min: nullableNumber,
  duration_days: nullableNumber,
  includes: z.array(z.string()).nullable(),
  excludes: z.array(z.string()).nullable(),
  documents_needed: z.array(z.string()).nullable(),
  itinerary: z.array(ItineraryDaySchema).nullable(),
  media: z.array(MediaSchema),
  rules: ActivityRulesSchema,
  /** When the owner last checked this listing (ISO date). Shown on the owner screen. */
  last_checked: nullableString,
});

export const SlotSchema = z.object({
  id: z.string(),
  activity_id: z.string(),
  /** ISO local datetime, e.g. 2026-12-12T10:00 (trips: departure). */
  start: z.string(),
  capacity: z.number().int().nonnegative(),
  /** Seats already booked outside the assistant (OkGhumo / walk-ins) when the KB was written. */
  booked: z.number().int().nonnegative(),
  status: z.enum(["open", "cancelled"]),
});

/** An offer the AI may mention ONLY when all its conditions hold (checked in code). */
export const OfferSchema = z.object({
  id: z.string(),
  text: z.string(),
  /** null = applies to all activities */
  activity_ids: z.array(z.string()).nullable(),
  min_group_size: nullableNumber,
  /** ISO dates, inclusive. null = no limit on that side. */
  valid_from: nullableString,
  valid_to: nullableString,
});

export const FaqSchema = z.object({
  q: z.string(),
  a: z.string(),
  approved_by: z.string(),
  /** ISO date after which the answer is no longer used. null = no expiry. */
  expires_at: nullableString.optional(),
});

export const SettingsSchema = z.object({
  /** AI answers calls after this many unanswered rings. null = not decided. */
  answer_after_rings: nullableNumber,
  /** AI always answers outside office hours. */
  answer_outside_office_hours: z.boolean(),
  /**
   * Holds auto-expire after N minutes unless confirmed (10% paid).
   * null = owner hasn't decided → the AI does NOT hold seats, it only takes details.
   */
  hold_expiry_min: z.number().int().positive().nullable(),
  /** What the AI may promise about callbacks, e.g. "within 2 hours". null = promise no time. */
  callback_promise: nullableString,
  /** First WhatsApp message after a missed call. {business} = business name. null = default text. */
  missed_call_message: nullableString.optional(),
  staff: z.array(z.object({ name: z.string(), role: nullableString })),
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
  settings: SettingsSchema,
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
  offers: z.array(OfferSchema),
  faq: z.array(FaqSchema),
  sales_rules: z.object({
    /** Questions to ask to qualify a lead, in order. */
    qualify: z.array(z.string()),
  }),
});

export type ActivityRules = z.infer<typeof ActivityRulesSchema>;
export type Activity = z.infer<typeof ActivitySchema>;
export type Slot = z.infer<typeof SlotSchema>;
export type Offer = z.infer<typeof OfferSchema>;
export type OperatorKB = z.infer<typeof OperatorKBSchema>;

/** A blank listing: every fact null until the owner decides it. */
export function blankActivity(id: string, type: Activity["type"], name: string): Activity {
  return {
    id,
    type,
    name,
    description: null,
    location: null,
    route: type === "multi_day_trip" ? { from: null, to: null } : null,
    price_inr: null,
    price_note: null,
    duration_min: null,
    duration_days: null,
    includes: null,
    excludes: null,
    documents_needed: null,
    itinerary: type === "multi_day_trip" ? [] : null,
    media: [],
    rules: {
      min_age: null,
      max_age: null,
      guardian_required_under: null,
      min_weight_kg: null,
      max_weight_kg: null,
      blocked_conditions: [],
      escalate_any_health_condition: true,
    },
    last_checked: null,
  };
}
