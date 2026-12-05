import { z } from "zod";
import { loadOperator, saveOperator, listOperators } from "@/lib/kb/load";
import { ActivitySchema, SlotSchema, SettingsSchema, OfferSchema, OperatorKBSchema, blankActivity } from "@/lib/kb/types";
import { findConflicts, undecidedFields } from "@/lib/kb/conflicts";

// TODO(friend): protect with an operator login before deploying.

export async function GET(request: Request) {
  const operatorId = new URL(request.url).searchParams.get("operatorId");
  if (!operatorId) return Response.json({ operators: await listOperators() });
  try {
    const kb = await loadOperator(operatorId);
    return Response.json({
      kb,
      conflicts: findConflicts(kb),
      undecided: Object.fromEntries(kb.activities.map((a) => [a.id, undecidedFields(a)])),
    });
  } catch {
    return Response.json({ error: "unknown operator" }, { status: 404 });
  }
}

const Body = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("new_activity"), operatorId: z.string(), type: z.enum(["day_activity", "multi_day_trip"]), name: z.string().min(2) }),
  z.object({ kind: z.literal("activity"), operatorId: z.string(), data: ActivitySchema }),
  z.object({ kind: z.literal("delete_activity"), operatorId: z.string(), id: z.string() }),
  z.object({ kind: z.literal("slot"), operatorId: z.string(), data: SlotSchema }),
  z.object({ kind: z.literal("delete_slot"), operatorId: z.string(), id: z.string() }),
  z.object({ kind: z.literal("offer"), operatorId: z.string(), data: OfferSchema }),
  z.object({ kind: z.literal("delete_offer"), operatorId: z.string(), id: z.string() }),
  z.object({ kind: z.literal("settings"), operatorId: z.string(), data: SettingsSchema }),
  z.object({ kind: z.literal("operator"), operatorId: z.string(), data: OperatorKBSchema.shape.operator }),
  z.object({ kind: z.literal("policies"), operatorId: z.string(), data: OperatorKBSchema.shape.policies }),
  z.object({
    kind: z.literal("faq_add"),
    operatorId: z.string(),
    q: z.string().trim().min(3).max(300),
    a: z.string().trim().min(1).max(2000),
    expires_at: z.string().nullable().default(null),
  }),
  z.object({ kind: z.literal("faq_delete"), operatorId: z.string(), q: z.string() }),
]);

const slug = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "listing";

function upsert<T extends { id: string }>(xs: T[], x: T) {
  const i = xs.findIndex((y) => y.id === x.id);
  if (i >= 0) xs[i] = x;
  else xs.push(x);
}

export async function PUT(request: Request) {
  const parsed = Body.safeParse(await request.json());
  if (!parsed.success) return Response.json({ error: parsed.error.issues }, { status: 400 });
  const b = parsed.data;
  let kb;
  try {
    kb = await loadOperator(b.operatorId);
  } catch {
    return Response.json({ error: "unknown operator" }, { status: 404 });
  }
  const today = new Date().toISOString().slice(0, 10);
  let createdId: string | undefined;

  switch (b.kind) {
    case "new_activity": {
      let id = slug(b.name);
      while (kb.activities.some((a) => a.id === id)) id += "-2";
      kb.activities.push(blankActivity(id, b.type, b.name));
      createdId = id;
      break;
    }
    case "activity":
      upsert(kb.activities, { ...b.data, last_checked: today });
      break;
    case "delete_activity":
      kb.activities = kb.activities.filter((a) => a.id !== b.id);
      kb.slots = kb.slots.filter((s) => s.activity_id !== b.id);
      break;
    case "slot":
      upsert(kb.slots, b.data);
      break;
    case "delete_slot":
      kb.slots = kb.slots.filter((s) => s.id !== b.id);
      break;
    case "offer":
      upsert(kb.offers, b.data);
      break;
    case "delete_offer":
      kb.offers = kb.offers.filter((o) => o.id !== b.id);
      break;
    case "settings":
      kb.settings = b.data;
      break;
    case "operator":
      kb.operator = { ...b.data, id: kb.operator.id };
      break;
    case "policies":
      kb.policies = b.data;
      break;
    case "faq_add":
      kb.faq = [
        ...kb.faq.filter((f) => f.q.toLowerCase() !== b.q.toLowerCase()),
        { q: b.q, a: b.a, approved_by: kb.operator.owner_name ?? "owner", expires_at: b.expires_at },
      ];
      break;
    case "faq_delete":
      kb.faq = kb.faq.filter((f) => f.q !== b.q);
      break;
  }

  const r = await saveOperator(kb);
  if (!r.ok) return Response.json({ error: "conflicts", conflicts: r.conflicts }, { status: 409 });
  return Response.json({ ok: true, createdId });
}
