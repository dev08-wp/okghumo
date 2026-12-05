import { z } from "zod";
import { loadOperator } from "@/lib/kb/load";
import * as store from "@/lib/store";

// Owner actions from the operator screen. TODO(friend): protect with an operator login.

const Body = z.discriminatedUnion("action", [
  /** 10% deposit paid in OkGhumo [SIMULATED] → booking confirmed. */
  z.object({ action: z.literal("confirm_hold"), operatorId: z.string(), holdId: z.string() }),
  z.object({ action: z.literal("release_hold"), operatorId: z.string(), holdId: z.string() }),
  /** [SIMULATED] a booking from Bucketlistt / another channel takes seats. */
  z.object({ action: z.literal("external_booking"), operatorId: z.string(), slotId: z.string(), seats: z.number().int().min(1) }),
  z.object({ action: z.literal("cancel_slot"), operatorId: z.string(), slotId: z.string(), reason: z.string().max(200) }),
  z.object({ action: z.literal("send_draft"), operatorId: z.string(), messageId: z.string(), text: z.string().max(2000).optional() }),
  z.object({
    action: z.literal("answer_question"),
    operatorId: z.string(),
    questionId: z.string(),
    answer: z.string().min(1).max(2000),
    mode: z.enum(["customer_only", "teach"]),
    expiresAt: z.string().nullable(),
  }),
  z.object({ action: z.literal("assign_followup"), operatorId: z.string(), followUpId: z.string(), owner: z.string().nullable() }),
  z.object({ action: z.literal("close_followup"), operatorId: z.string(), followUpId: z.string() }),
  /** [SIMULATED] Someone called and nobody picked up → the desk messages them on WhatsApp. Use made-up numbers only. */
  z.object({ action: z.literal("missed_call"), operatorId: z.string(), phone: z.string().trim().regex(/^\+?[0-9][0-9 -]{3,18}$/, "digits only") }),
  /** Owner takes over a WhatsApp chat (desk stops auto-replying) or hands it back. */
  z.object({ action: z.literal("pause_bot"), operatorId: z.string(), customerId: z.string().min(1).max(64), paused: z.boolean() }),
  /** Owner writes to the customer in their WhatsApp chat [SIMULATED]. */
  z.object({ action: z.literal("send_whatsapp"), operatorId: z.string(), customerId: z.string().min(1).max(64), text: z.string().trim().min(1).max(2000) }),
]);

export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json());
  if (!parsed.success) return Response.json({ error: parsed.error.issues }, { status: 400 });
  const b = parsed.data;
  let kb;
  try {
    kb = await loadOperator(b.operatorId);
  } catch {
    return Response.json({ error: "unknown operator" }, { status: 404 });
  }
  const op = kb.operator.id;
  const slot = (id: string) => {
    const s = kb.slots.find((x) => x.id === id);
    if (!s) throw new Error("unknown slot");
    return s;
  };
  try {
    switch (b.action) {
      case "confirm_hold":
        return Response.json(await store.setHoldStatus(op, b.holdId, "confirmed"));
      case "release_hold":
        return Response.json(await store.setHoldStatus(op, b.holdId, "released"));
      case "external_booking":
        await store.addExternalBooking(op, slot(b.slotId), b.seats);
        return Response.json({ ok: true });
      case "cancel_slot":
        return Response.json(await store.cancelSlot(kb, b.slotId, b.reason));
      case "send_draft":
        return Response.json(await store.sendDraft(op, b.messageId, b.text));
      case "answer_question":
        return Response.json(await store.answerQuestion(op, b.questionId, b.answer, b.mode, b.expiresAt));
      case "assign_followup":
        return Response.json(await store.updateFollowUp(op, b.followUpId, { owner: b.owner }));
      case "close_followup":
        return Response.json(await store.updateFollowUp(op, b.followUpId, { status: "done" }));
      case "missed_call":
        return Response.json(await store.logMissedCall(kb, b.phone.replace(/[ -]/g, "")));
      case "pause_bot":
        return Response.json(await store.setBotPaused(op, b.customerId, b.paused));
      case "send_whatsapp":
        return Response.json(await store.addOutbox(op, b.customerId, b.text, "Owner reply on WhatsApp", "sent"));
    }
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
