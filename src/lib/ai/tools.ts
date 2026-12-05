import type Anthropic from "@anthropic-ai/sdk";
import type { OperatorKB } from "../kb/types";
import { checkGroup, type Person } from "../rules/eligibility";
import * as store from "../store";

/**
 * The ONLY way the model learns operator facts. Every tool reads the operator KB or the store.
 * Tool outputs keep nulls: null = "operator has not provided this", which the model must say.
 */

const NULL_NOTE = "Any null value means the operator has NOT provided it. Say you don't know; never guess.";

const nullable = (type: string) => ({ type: [type, "null"] });

type ToolDef = Anthropic.Beta.Messages.BetaTool;

const obj = (properties: Record<string, unknown>): ToolDef["input_schema"] => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

export const TOOLS: ToolDef[] = [
  {
    name: "get_operator_info",
    description: "Operator name, location, languages and office hours.",
    input_schema: obj({}),
  },
  {
    name: "list_activities",
    description: "List every activity this operator offers, with price and basic rules.",
    input_schema: obj({}),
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
    description: "Open slots and real seats left for an activity on a date (YYYY-MM-DD).",
    input_schema: obj({
      activity_id: { type: "string" },
      date: { type: "string" },
      group_size: { type: "integer" },
    }),
  },
  {
    name: "create_hold",
    description:
      "Hold seats on a slot for this customer. Replaces their previous hold on the same slot. A hold is NOT a confirmed booking: the operator confirms.",
    input_schema: obj({ slot_id: { type: "string" }, seats: { type: "integer" } }),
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
    description: "Search the operator's approved FAQ answers.",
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
      notes: nullable("string"),
    }),
  },
  {
    name: "log_open_question",
    description:
      "Use when the customer asks something the KB can't answer. The owner will see it and reply.",
    input_schema: obj({ question: { type: "string" } }),
  },
  {
    name: "request_human",
    description:
      "Hand over to the owner: health/medical questions, injuries, complaints, refunds, angry customers, or anything risky.",
    input_schema: obj({
      reason: { type: "string" },
      urgency: { type: "string", enum: ["low", "normal", "urgent"] },
    }),
  },
].map((t) => ({ ...t, strict: true }));

export interface ToolCtx {
  kb: OperatorKB;
  customerId: string;
  /** Set by tools so the route can mark the enquiry status. */
  flags: { held?: boolean; needsHuman?: boolean };
}

type Input = Record<string, unknown>;

export function runTool(name: string, input: Input, ctx: ToolCtx): unknown {
  const { kb, customerId } = ctx;
  const opId = kb.operator.id;
  const activity = (id: unknown) => kb.activities.find((a) => a.id === id);

  switch (name) {
    case "get_operator_info":
      return { ...kb.operator, _note: NULL_NOTE };

    case "list_activities":
      return {
        activities: kb.activities.map((a) => ({
          id: a.id,
          name: a.name,
          description: a.description,
          price_inr: a.price_inr,
          price_note: a.price_note,
          duration_min: a.duration_min,
          includes: a.includes,
          rules: a.rules,
        })),
        _note: NULL_NOTE,
      };

    case "check_eligibility": {
      const a = activity(input.activity_id);
      if (!a) return { error: "unknown activity_id", valid_ids: kb.activities.map((x) => x.id) };
      const people = (input.people as Person[]) ?? [];
      if (!people.length) return { error: "pass at least one person" };
      return { activity: a.name, ...checkGroup(a.rules, people) };
    }

    case "check_availability": {
      const a = activity(input.activity_id);
      if (!a) return { error: "unknown activity_id", valid_ids: kb.activities.map((x) => x.id) };
      const date = String(input.date);
      const size = Number(input.group_size);
      const slots = kb.slots
        .filter((s) => s.activity_id === a.id && s.start.startsWith(date))
        .map((s) => ({
          slot_id: s.id,
          start: s.start,
          status: s.status,
          seats_left: s.status === "open" ? store.seatsLeft(s) : 0,
        }));
      return {
        activity: a.name,
        date,
        group_size: size,
        slots,
        fits_group: slots.filter((s) => s.status === "open" && s.seats_left >= size).map((s) => s.slot_id),
        _note: slots.length ? undefined : "No slots in the KB for this date. Do not offer any time.",
      };
    }

    case "create_hold": {
      const slot = kb.slots.find((s) => s.id === input.slot_id);
      if (!slot) return { error: "unknown slot_id" };
      const r = store.createHold(opId, slot, customerId, Number(input.seats));
      if (r.ok) ctx.flags.held = true;
      return r.ok
        ? { ok: true, hold_id: r.hold.id, seats: r.hold.seats, start: slot.start, status: "HELD_NOT_CONFIRMED" }
        : r;
    }

    case "get_policy": {
      const topic = input.topic as keyof OperatorKB["policies"];
      return { topic, text: kb.policies[topic] ?? null, _note: NULL_NOTE };
    }

    case "search_faq": {
      const words = String(input.query).toLowerCase().split(/\W+/).filter((w) => w.length > 2);
      const all = [
        ...kb.faq,
        ...store.approvedAnswers(opId).map((q) => ({ q: q.question, a: q.answer!, approved_by: "owner" })),
      ];
      const hits = all.filter((f) => words.some((w) => f.q.toLowerCase().includes(w)));
      return { results: hits.slice(0, 5), _note: hits.length ? undefined : "No approved answer. Log an open question." };
    }

    case "update_customer_memory": {
      const patch: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(input)) if (v !== null) patch[k] = v;
      const c = store.updateCustomer(opId, customerId, patch);
      return { saved: true, profile: c.profile, name: c.name };
    }

    case "log_open_question": {
      store.addOpenQuestion(opId, customerId, String(input.question));
      return { logged: true, tell_customer: "The owner will get back to them on this." };
    }

    case "request_human": {
      store.addFollowUp(opId, customerId, String(input.reason), input.urgency as "low" | "normal" | "urgent");
      ctx.flags.needsHuman = true;
      return { logged: true, tell_customer: "A person from the team will contact them." };
    }

    default:
      return { error: `unknown tool ${name}` };
  }
}
