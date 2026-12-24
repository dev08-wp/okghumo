import type { ToolSpec } from "./llm/types";
import type { OperatorKB } from "../kb/types";
import { checkGroup, type Person } from "../rules/eligibility";
import { checkOffers } from "../rules/offers";
import * as store from "../store";
import { deskFaqs } from "./faq-from-listing";
import type { Channel } from "../store";

/**
 * The ONLY way the model learns operator facts. Every tool reads the operator KB or the store.
 * Outputs keep nulls: null = "operator has not provided this", which the model must say.
 */

const NULL_NOTE = "Any null value means the operator has NOT provided it. Say you don't know; never guess.";

const nullable = (type: string) => ({ type: [type, "null"] });

type ToolDef = { name: string; description: string; input_schema: Record<string, unknown> };

const obj = (properties: Record<string, unknown>): Record<string, unknown> => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

const DEFS: ToolDef[] = [
  {
    name: "get_operator_info",
    description: "Operator name, location, languages, office hours, and what callback time may be promised.",
    input_schema: obj({}),
  },
  {
    name: "list_activities",
    description: "List every activity/trip this operator offers: id, type, name, price, duration, route.",
    input_schema: obj({}),
  },
  {
    name: "get_activity",
    description:
      "Full details of one activity or trip: description, includes/excludes, documents needed, day-by-day plan (stay, meals, activities), rules, and whether photos/videos exist.",
    input_schema: obj({ activity_id: { type: "string" } }),
  },
  {
    name: "check_eligibility",
    description:
      "Decide if people can do an activity (age, weight, health). ALWAYS call this before saying yes or no to anyone. The result is final; you only explain it. Pass every group member.",
    input_schema: obj({
      activity_id: { type: "string" },
      people: {
        type: "array",
        items: obj({
          age: nullable("integer"),
          weight_kg: nullable("number"),
          conditions: { type: "array", items: { type: "string" } },
        }),
      },
    }),
  },
  {
    name: "check_availability",
    description: "Live open slots/departures and real seats left for an activity on a date (YYYY-MM-DD).",
    input_schema: obj({
      activity_id: { type: "string" },
      date: { type: "string" },
      group_size: { type: "integer" },
    }),
  },
  {
    name: "check_offers",
    description:
      "Which offers/discounts apply. Mention ONLY offers with status 'applies'. Use null for unknown group size or date.",
    input_schema: obj({
      activity_id: { type: "string" },
      group_size: nullable("integer"),
      date: nullable("string"),
    }),
  },
  {
    name: "create_hold",
    description:
      "Hold seats on a slot for this customer. Replaces their earlier hold on the same slot. A hold EXPIRES unless the customer pays the deposit and the team confirms. It is NOT a confirmed booking.",
    input_schema: obj({ slot_id: { type: "string" }, seats: { type: "integer" } }),
  },
  {
    name: "release_hold",
    description: "The customer wants to cancel seats you held for them on a slot.",
    input_schema: obj({ slot_id: { type: "string" } }),
  },
  {
    name: "get_policy",
    description: "Read one operator policy.",
    input_schema: obj({
      topic: {
        type: "string",
        enum: ["cancellation", "weather", "payment", "refund", "what_to_bring", "meeting_point"],
      },
    }),
  },
  {
    name: "search_faq",
    description: "Search answers the owner has approved.",
    input_schema: obj({ query: { type: "string" } }),
  },
  {
    name: "update_customer_memory",
    description:
      "Save what the customer wants. Call whenever they share or CHANGE details (name, activity, date, group size, ages). Use null for fields that did not change.",
    input_schema: obj({
      name: nullable("string"),
      activity_id: nullable("string"),
      date: nullable("string"),
      group_size: nullable("integer"),
      members: {
        type: ["array", "null"],
        items: obj({ age: nullable("integer"), weight_kg: nullable("number") }),
      },
      language: nullable("string"),
      notes: nullable("string"),
    }),
  },
  {
    name: "log_open_question",
    description: "Use when the customer asks something your tools can't answer. The owner will reply to them.",
    input_schema: obj({ question: { type: "string" } }),
  },
  {
    name: "request_human",
    description:
      "Hand over to staff: health/medical questions, injuries, complaints, refunds, bargaining, angry customers, or anything risky. Include a short summary so staff don't re-ask.",
    input_schema: obj({
      summary: { type: "string" },
      urgency: { type: "string", enum: ["low", "normal", "urgent"] },
    }),
  },
];

export const TOOLS: ToolSpec[] = DEFS.map((t) => ({ name: t.name, description: t.description, schema: t.input_schema }));

export interface ToolCtx {
  kb: OperatorKB;
  customerId: string;
  channel: Channel;
  /** Preview ("Ask the AI" on the listing form): no writes, nothing reaches the dashboard. */
  preview: boolean;
}

type Input = Record<string, unknown>;

export async function runTool(name: string, input: Input, ctx: ToolCtx): Promise<unknown> {
  const { kb, customerId, preview } = ctx;
  const opId = kb.operator.id;
  const activity = (id: unknown) => kb.activities.find((a) => a.id === id);
  const badActivity = { error: "unknown activity_id", valid_ids: kb.activities.map((x) => x.id) };

  switch (name) {
    case "get_operator_info":
      return {
        ...kb.operator,
        callback_promise: kb.settings.callback_promise,
        _note: NULL_NOTE + " If callback_promise is null, do not promise any callback time.",
      };

    case "list_activities":
      return {
        activities: kb.activities.map((a) => ({
          id: a.id,
          type: a.type,
          name: a.name,
          location: a.location,
          route: a.route,
          price_inr: a.price_inr,
          price_note: a.price_note,
          duration_min: a.duration_min,
          duration_days: a.duration_days,
        })),
        _note: kb.activities.length ? NULL_NOTE : "The operator has not listed any activities yet.",
      };

    case "get_activity": {
      const a = activity(input.activity_id);
      if (!a) return badActivity;
      const { media, ...rest } = a;
      return {
        ...rest,
        media_available: { images: media.filter((m) => m.kind === "image").length, videos: media.filter((m) => m.kind === "video").length },
        _note: NULL_NOTE + " Media can be sent on WhatsApp by the team; on a call, offer to send it.",
      };
    }

    case "check_eligibility": {
      const a = activity(input.activity_id);
      if (!a) return badActivity;
      const people: Person[] = ((input.people as Partial<Person>[]) ?? []).map((p) => ({
        age: typeof p?.age === "number" ? p.age : null,
        weight_kg: typeof p?.weight_kg === "number" ? p.weight_kg : null,
        conditions: Array.isArray(p?.conditions) ? p.conditions.map(String) : [],
      }));
      if (!people.length) return { error: "pass at least one person" };
      return { activity: a.name, ...checkGroup(a.rules, people) };
    }

    case "check_availability": {
      const a = activity(input.activity_id);
      if (!a) return badActivity;
      const date = String(input.date);
      const size = Number(input.group_size);
      const slots = [];
      for (const s of kb.slots.filter((x) => x.activity_id === a.id && x.start.startsWith(date)))
        slots.push({ slot_id: s.id, start: s.start, ...(await store.slotLive(opId, s)) });
      return {
        activity: a.name,
        date,
        group_size: size,
        slots,
        fits_group: slots.filter((s) => s.status === "open" && s.seats_left >= size).map((s) => s.slot_id),
        can_hold: kb.settings.hold_expiry_min !== null,
        _note: slots.length
          ? kb.settings.hold_expiry_min === null
            ? "Owner has not enabled holds: take their details and tell them the team will confirm. Do not hold."
            : undefined
          : "No slots in the system for this date. Do not offer any time.",
      };
    }

    case "check_offers": {
      const a = activity(input.activity_id);
      if (!a) return badActivity;
      const results = checkOffers(kb.offers, {
        activity_id: a.id,
        group_size: (input.group_size as number | null) ?? null,
        date: (input.date as string | null) ?? null,
      });
      return { results, _note: results.length ? undefined : "No offers. Do not offer any discount." };
    }

    case "create_hold": {
      const slot = kb.slots.find((s) => s.id === input.slot_id);
      if (!slot) return { error: "unknown slot_id" };
      const expiry = kb.settings.hold_expiry_min;
      if (expiry === null) return { ok: false, reason: "owner has not enabled holds; take details, team will confirm" };
      if (preview) return { ok: true, preview: true, status: "HELD_NOT_CONFIRMED", expires_in_min: expiry };
      const r = await store.createHold(opId, slot, customerId, Number(input.seats), expiry);
      return r.ok
        ? {
            ok: true,
            seats: r.hold.seats,
            start: slot.start,
            status: "HELD_NOT_CONFIRMED",
            expires_in_min: expiry,
            payment_policy: kb.policies.payment,
          }
        : r;
    }

    case "release_hold":
      if (preview) return { ok: true, preview: true };
      return await store.releaseCustomerHold(opId, customerId, String(input.slot_id));

    case "get_policy": {
      const topic = input.topic as keyof OperatorKB["policies"];
      return { topic, text: kb.policies[topic] ?? null, _note: NULL_NOTE };
    }

    case "search_faq": {
      const words = String(input.query).toLowerCase().split(/\W+/).filter((w) => w.length > 2);
      const today = new Date().toISOString().slice(0, 10);
      const all = await deskFaqs(kb, today);
      const hits = all.filter((f) => words.some((w) => [f.q, ...(f.also ?? [])].some((p) => p.toLowerCase().includes(w))));
      return {
        results: hits.slice(0, 5).map((f) => ({ q: f.q, a: f.a, from: f.source === "data" ? "owner's listing" : "owner-approved FAQ" })),
        _note: hits.length ? undefined : "No approved answer. Log an open question.",
      };
    }

    case "update_customer_memory": {
      const patch: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(input)) if (v !== null) patch[k] = v;
      if (preview) return { saved: true, preview: true };
      const c = await store.updateCustomer(opId, customerId, patch);
      return { saved: true, profile: c.profile, name: c.name };
    }

    case "log_open_question":
      if (!preview) await store.addOpenQuestion(opId, customerId, String(input.question));
      return { logged: true, tell_customer: "The owner will reply to them (on WhatsApp)." };

    case "request_human": {
      const summary = String(input.summary);
      const urgency = (["low", "normal", "urgent"].includes(String(input.urgency)) ? input.urgency : "normal") as "low" | "normal" | "urgent";
      if (preview) return { logged: true, preview: true, ticket: "T-PREVIEW", callback_promise: kb.settings.callback_promise };
      // [SIMULATED] warm transfer: staff are busy in the demo, so it becomes a ticket (callback task)
      // with the full summary + a WhatsApp recap to the customer. Never silence.
      const { ticket, isNew } = await store.openTicket(opId, customerId, ctx.channel === "voice" ? "callback" : "handover", summary, urgency);
      const label = store.ticketLabel(ticket.number);
      if (isNew)
        await store.addOutbox(
          opId,
          customerId,
          `Thanks for contacting ${kb.operator.name}. We've noted: "${summary}". Your ticket number is ${label}. A person from our team will get back to you${kb.settings.callback_promise ? `: ${kb.settings.callback_promise.trim()}` : ""}.`,
          "handover recap",
          "sent",
        );
      return {
        logged: true,
        ticket: label,
        already_open: !isNew,
        transfer: "staff unavailable [SIMULATED], ticket created, WhatsApp recap sent",
        callback_promise: kb.settings.callback_promise,
        tell_customer: `Give them ticket number ${label}. A person from the team will contact them. Only promise a time if callback_promise is not null.`,
      };
    }

    default:
      return { error: `unknown tool ${name}` };
  }
}

/** Human-readable source of each fact, shown next to every AI reply on the owner screen. */
export function sourceLabel(name: string, input: Input, kb: OperatorKB): string | null {
  const a = kb.activities.find((x) => x.id === input.activity_id);
  const an = a?.name ?? String(input.activity_id ?? "");
  const checked = a?.last_checked ? ` (checked ${a.last_checked})` : "";
  switch (name) {
    case "get_operator_info":
      return "Operator profile";
    case "list_activities":
      return "Listings";
    case "get_activity":
      return `${an} › listing${checked}`;
    case "check_eligibility":
      return `${an} › safety rules${checked}`;
    case "check_availability":
      return `${an} › live slots`;
    case "check_offers":
      return `Offers › ${an}`;
    case "get_policy":
      return `Policy › ${String(input.topic)}`;
    case "search_faq":
      return "Approved answers";
    case "request_human":
      return "Ticket raised";
    default:
      return null;
  }
}
