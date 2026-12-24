import { z } from "zod";
import { loadOperator, saveOperator } from "@/lib/kb/load";
import { firstMessage } from "@/lib/ai/desk";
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
    /** faq = also add it to the FAQ document, so the desk sends it word for word from now on. */
    mode: z.enum(["customer_only", "teach", "faq"]),
    expiresAt: z.string().nullable(),
    /** The question as it should read in the FAQ (defaults to the customer's words). */
    faqQuestion: z.string().trim().max(300).optional(),
  }),
  /** Close a ticket; the note (if any) goes to the customer on WhatsApp. */
  z.object({ action: z.literal("resolve_ticket"), operatorId: z.string(), followUpId: z.string(), message: z.string().trim().max(2000).nullable() }),
  /** A missed caller who never replied: write a follow-up DRAFT. The owner presses send; nothing goes out on its own. */
  z.object({ action: z.literal("draft_nudge"), operatorId: z.string(), customerId: z.string().min(1).max(64) }),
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
      case "answer_question": {
        if (b.mode !== "faq") return Response.json(await store.answerQuestion(op, b.questionId, b.answer, b.mode, b.expiresAt));
        const q = (await store.dashboard(kb)).needsYouNow.questionGroups.flatMap((g) => g.questions).find((x) => x.id === b.questionId);
        if (!q) return Response.json({ error: "question not found or already answered" }, { status: 400 });
        const question = b.faqQuestion?.trim() || q.question.trim();
        // FAQ document first: if it can't be saved (conflict with the listing), nothing is sent.
        kb.faq = [
          ...kb.faq.filter((f) => f.q.toLowerCase() !== question.toLowerCase()),
          { q: question, a: b.answer.trim(), approved_by: kb.operator.owner_name ?? "owner", expires_at: b.expiresAt ? b.expiresAt.slice(0, 10) : null },
        ];
        const saved = await saveOperator(kb);
        if (!saved.ok)
          return Response.json(
            { error: `Not added: it disagrees with your listing (${saved.conflicts.map((c) => c.message).join("; ")}). Fix one of them first.`, conflicts: saved.conflicts },
            { status: 409 },
          );
        return Response.json({ ...(await store.answerQuestion(op, b.questionId, b.answer, "faq", b.expiresAt)), addedToFaq: question });
      }
      case "resolve_ticket":
        return Response.json(await store.resolveTicket(op, b.followUpId, b.message));
      case "draft_nudge":
        return Response.json(
          await store.addOutbox(
            op,
            b.customerId,
            `Hi! You called ${kb.operator.name} earlier and we couldn't pick up. Can we help you with a trip? Just reply here, or reply 0 to talk to a person.`,
            "follow-up for a missed caller who didn't reply",
            "draft",
          ),
        );
      case "assign_followup":
        return Response.json(await store.updateFollowUp(op, b.followUpId, { owner: b.owner }));
      case "close_followup":
        return Response.json(await store.updateFollowUp(op, b.followUpId, { status: "done" }));
      case "missed_call":
        return Response.json(await store.logMissedCall(kb, b.phone.replace(/[ -]/g, ""), "simulated", firstMessage));
      case "pause_bot":
        return Response.json(await store.setBotPaused(op, b.customerId, b.paused));
      case "send_whatsapp":
        return Response.json(await store.addOutbox(op, b.customerId, b.text, "Owner reply on WhatsApp", "sent"));
    }
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
