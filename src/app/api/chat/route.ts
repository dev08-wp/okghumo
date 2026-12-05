import { z } from "zod";
import { loadOperator } from "@/lib/kb/load";
import { chat } from "@/lib/ai/agent";
import { LLMBusyError } from "@/lib/ai/llm";

const Body = z.object({
  operatorId: z.string(),
  customerId: z.string().min(1).max(64),
  channel: z.enum(["chat", "voice", "whatsapp"]).default("chat"),
  preview: z.boolean().default(false),
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(4000) }))
    .min(1)
    .max(40)
    .refine((m) => m[m.length - 1].role === "user", "last message must be from the user"),
});

export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json());
  if (!parsed.success) return Response.json({ error: parsed.error.issues }, { status: 400 });
  const { operatorId, ...rest } = parsed.data;
  let kb;
  try {
    kb = await loadOperator(operatorId);
  } catch {
    return Response.json({ error: "unknown operator" }, { status: 404 });
  }
  try {
    return Response.json(await chat({ kb, ...rest }));
  } catch (e) {
    if (e instanceof LLMBusyError)
      return Response.json(
        { error: "busy", reply: "Sorry, our assistant is busy right now. Please try again in a minute.", sources: [], flagged: [] },
        { status: 429 },
      );
    console.error(e);
    return Response.json({ error: "assistant unavailable" }, { status: 500 });
  }
}
