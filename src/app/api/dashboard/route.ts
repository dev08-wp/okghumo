import { dashboard } from "@/lib/store";
import { loadOperator } from "@/lib/kb/load";
import { storageKind } from "@/lib/storage";

// TODO(friend): protect with an operator login before deploying.
export async function GET(request: Request) {
  const operatorId = new URL(request.url).searchParams.get("operatorId") ?? "";
  try {
    const kb = await loadOperator(operatorId);
    return Response.json({
      storage: storageKind(),
      operator: kb.operator,
      settings: kb.settings,
      activities: kb.activities.map((a) => ({ id: a.id, name: a.name, last_checked: a.last_checked })),
      ...(await dashboard(kb)),
    });
  } catch {
    return Response.json({ error: "unknown operator" }, { status: 404 });
  }
}
