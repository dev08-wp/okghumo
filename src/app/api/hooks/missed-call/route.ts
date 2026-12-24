import { logMissedCall } from "@/lib/store";
import { firstMessage } from "@/lib/ai/desk";
import { normalizePhone, waLink } from "@/lib/phone";
import { hookContext } from "../shared";

// Called by MacroDroid on the owner's Android phone when a call is missed (REAL number).
//   POST /api/hooks/missed-call?op=<operator>&reply=link     header  x-hook-secret: <HOOK_SECRET>
//   body {"phone": "{call_number}"}
// reply=link → plain text https://wa.me/<number>?text=<first message>, for MacroDroid to open
// reply=text → plain text first message;  default → JSON.
// A repeat call from the same number within 30 minutes returns an EMPTY body: send nothing.
export async function POST(request: Request) {
  const ctx = await hookContext(request, "missed-call");
  if ("error" in ctx) return ctx.error;
  const raw = await request.text();
  let phoneIn = "";
  try {
    phoneIn = String((JSON.parse(raw) as { phone?: unknown }).phone ?? "");
  } catch {
    phoneIn = new URLSearchParams(raw).get("phone") ?? "";
  }
  const phone = normalizePhone(phoneIn);
  if (!phone) {
    await ctx.record(false, `no valid number in "${phoneIn.slice(0, 30)}" (hidden caller, or {call_number} not filled in)`);
    return Response.json({ error: "no valid phone number (hidden or private callers can't be messaged)" }, { status: 400 });
  }

  const { text, repeat } = await logMissedCall(ctx.kb, phone, "phone", firstMessage);
  await ctx.record(true, repeat ? `missed call from +${phone} again within 30 min: no second message` : `missed call from +${phone}: first message ready`);
  const mode = ctx.url.searchParams.get("reply");
  const plain = (s: string) => new Response(s, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
  if (mode === "link") return plain(text ? waLink(phone, text) : "");
  if (mode === "text") return plain(text ?? "");
  return Response.json({ phone, repeat, text, link: text ? waLink(phone, text) : null });
}
