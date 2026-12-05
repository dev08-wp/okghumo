import { loadOperator } from "@/lib/kb/load";
import { sameSecret } from "@/lib/phone";
import { logHook, type HookEvent } from "@/lib/store";

// Shared checks for webhooks the owner's Android phone calls (MacroDroid, AutoResponder).
// They use their own secret (HOOK_SECRET) instead of the site password.
export async function hookContext(request: Request, hook: HookEvent["hook"]) {
  const fail = async (status: number, error: string) => {
    await logHook({ operatorId: null, hook, ok: false, note: error }).catch(() => {});
    return { error: Response.json({ error }, { status }) };
  };
  const secret = process.env.HOOK_SECRET;
  if (!secret) return fail(503, "HOOK_SECRET is not set on the server");
  const url = new URL(request.url);
  const given = request.headers.get("x-hook-secret") ?? url.searchParams.get("key");
  if (!sameSecret(given, secret)) return fail(401, "wrong secret");
  const op = url.searchParams.get("op") ?? process.env.DEFAULT_OPERATOR_ID;
  if (!op) return fail(400, "add ?op=<operator id> to the URL");
  try {
    const kb = await loadOperator(op);
    /** Records what this request did, for the "Phone connection" panel on Today. */
    const record = (ok: boolean, note: string) => logHook({ operatorId: kb.operator.id, hook, ok, note }).catch(() => {});
    return { kb, url, record };
  } catch {
    return fail(404, `unknown operator "${op}"`);
  }
}
