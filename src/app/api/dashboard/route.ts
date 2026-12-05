import { dashboard } from "@/lib/store";
import { loadOperator } from "@/lib/kb/load";

// TODO(friend): protect with a simple operator login before deploying.
export async function GET(request: Request) {
  const operatorId = new URL(request.url).searchParams.get("operatorId") ?? "";
  try {
    const kb = loadOperator(operatorId);
    return Response.json({ operator: kb.operator, slots: kb.slots, ...dashboard(operatorId) });
  } catch {
    return Response.json({ error: "unknown operator" }, { status: 404 });
  }
}
