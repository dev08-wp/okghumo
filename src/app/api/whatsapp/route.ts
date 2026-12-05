import { whatsappThread } from "@/lib/store";

// [SIMULATED] The customer's WhatsApp chat with the business: missed-call message, FAQ answers,
// AI desk replies and the owner's own messages, in time order.
export async function GET(request: Request) {
  const u = new URL(request.url);
  const operatorId = u.searchParams.get("operatorId");
  const customerId = u.searchParams.get("customerId");
  if (!operatorId || !customerId) return Response.json({ error: "operatorId and customerId required" }, { status: 400 });
  return Response.json({ thread: await whatsappThread(operatorId, customerId) });
}
