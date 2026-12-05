import { loadOperator } from "@/lib/kb/load";
import { sameSecret } from "@/lib/phone";

// Shared checks for webhooks the owner's Android phone calls (MacroDroid, AutoResponder).
// They use their own secret (HOOK_SECRET) instead of the site password.
export async function hookContext(request: Request) {
  const secret = process.env.HOOK_SECRET;
  if (!secret) return { error: Response.json({ error: "HOOK_SECRET is not set on the server" }, { status: 503 }) };
  const url = new URL(request.url);
  const given = request.headers.get("x-hook-secret") ?? url.searchParams.get("key");
  if (!sameSecret(given, secret)) return { error: Response.json({ error: "wrong secret" }, { status: 401 }) };
  const op = url.searchParams.get("op") ?? process.env.DEFAULT_OPERATOR_ID;
  if (!op) return { error: Response.json({ error: "add ?op=<operator id> to the URL" }, { status: 400 }) };
  try {
    return { kb: await loadOperator(op), url };
  } catch {
    return { error: Response.json({ error: "unknown operator" }, { status: 404 }) };
  }
}
