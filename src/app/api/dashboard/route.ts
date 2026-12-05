import { dashboard } from "@/lib/store";
import { loadOperator } from "@/lib/kb/load";
import { storageKind } from "@/lib/storage";
import { deskFaqs } from "@/lib/ai/faq-from-listing";
import { faqKey } from "@/lib/ai/faq";

// TODO(friend): protect with an operator login before deploying.
export async function GET(request: Request) {
  const operatorId = new URL(request.url).searchParams.get("operatorId") ?? "";
  try {
    const kb = await loadOperator(operatorId);
    return Response.json({
      storage: storageKind(),
      operator: kb.operator,
      settings: kb.settings,
      activities: kb.activities.map((a) => ({ id: a.id, name: a.name, type: a.type, last_checked: a.last_checked })),
      // What the desk knows, so the owner sees every saved listing change on Today.
      setup: {
        slots: kb.slots.length,
        offers: kb.offers.length,
        policies_filled: Object.values(kb.policies).filter((v) => v !== null && String(v).trim() !== "").length,
        policies_total: Object.keys(kb.policies).length,
        faq: kb.faq.length,
      },
      // The FAQ document the desk answers from, word for word (owner's FAQ + answers quoting the listing).
      faqDoc: (await deskFaqs(kb, new Date().toISOString().slice(0, 10))).map((f) => ({ key: faqKey(f), q: f.q, a: f.a, source: f.source })),
      ...(await dashboard(kb)),
    });
  } catch {
    return Response.json({ error: "unknown operator" }, { status: 404 });
  }
}
