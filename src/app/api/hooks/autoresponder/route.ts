import { z } from "zod";
import { chat } from "@/lib/ai/agent";
import { LLMBusyError } from "@/lib/ai/llm";
import { activeMissedCall, addFollowUp, appendTurns, whatsappThread } from "@/lib/store";
import { normalizePhone } from "@/lib/phone";
import { hookContext } from "../shared";

// Called by "AutoResponder for WhatsApp" on the owner's Android phone for each incoming WhatsApp
// message (REAL). Format: autoresponder.ai "connect your messengers to a web server".
//   POST /api/hooks/autoresponder?op=<operator>     header  X-Hook-Secret: <HOOK_SECRET>
// Replies ONLY to numbers whose call was missed in the last 7 days and whose chat the owner
// hasn't taken over. Everyone else (friends, family, groups, saved contacts) gets no reply.
const Body = z.object({
  query: z.object({
    sender: z.string(),
    message: z.string(),
    isGroup: z.boolean().optional(),
    isTestMessage: z.boolean().optional(),
  }),
});
const replies = (...messages: string[]) => Response.json({ replies: messages.map((message) => ({ message })) });

export async function POST(request: Request) {
  const ctx = await hookContext(request, "autoresponder");
  if ("error" in ctx) return ctx.error;
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    await ctx.record(false, "request isn't in AutoResponder's web-server format");
    return Response.json({ replies: [{ message: "Bad request" }] }, { status: 400 });
  }
  const q = parsed.data.query;
  if (q.isTestMessage) {
    await ctx.record(true, "AutoResponder test message: connected");
    return replies("OkGhumo AI Desk is connected. Real customers get answers here after a missed call.");
  }
  if (q.isGroup || !q.message.trim()) return replies();

  // The notification shows a number only for unsaved contacts, which is who we want.
  const customerId = normalizePhone(q.sender);
  if (!customerId) return replies(); // a saved contact's name: never auto-reply
  const kb = ctx.kb;
  const call = await activeMissedCall(kb.operator.id, customerId);
  if (!call) {
    await ctx.record(true, `message from +${customerId}: no missed call in 7 days, not answered`);
    return replies();
  }

  const text = q.message.trim().slice(0, 4000);
  if (call.botPaused) {
    // Owner is handling this chat: just record the message so it shows on Today.
    await appendTurns(kb.operator.id, customerId, "whatsapp", [{ at: new Date().toISOString(), role: "customer", text }]);
    await ctx.record(true, `message from +${customerId}: you're replying yourself, desk stayed quiet`);
    return replies();
  }

  const history = (await whatsappThread(kb.operator.id, customerId))
    .slice(-30)
    .map((m) => ({ role: m.from === "customer" ? ("user" as const) : ("assistant" as const), content: m.text.slice(0, 4000) }));
  try {
    const out = await chat({ kb, customerId, channel: "whatsapp", messages: [...history, { role: "user", content: text }] });
    await ctx.record(true, `answered +${customerId} (${out.model === "faq (no AI)" ? "FAQ" : out.model})`);
    return replies(out.reply);
  } catch (e) {
    // The AI couldn't answer (no key, quota, outage). Never leave the customer in silence:
    // record the message, tell the owner, and send a holding reply.
    if (!(e instanceof LLMBusyError)) console.error(e);
    const now = new Date().toISOString();
    const holding = "Thanks for your message! We'll get back to you shortly.";
    await appendTurns(kb.operator.id, customerId, "whatsapp", [
      { at: now, role: "customer", text },
      { at: now, role: "assistant", text: holding, sources: [] },
    ]);
    await addFollowUp(kb.operator.id, customerId, "handover", `AI desk couldn't answer on WhatsApp: "${text.slice(0, 200)}"`, "normal");
    await ctx.record(false, `AI couldn't answer +${customerId}: ${e instanceof LLMBusyError ? "free quota / busy" : "error (check LLM key)"}; holding reply sent`);
    return replies(holding);
  }
}
