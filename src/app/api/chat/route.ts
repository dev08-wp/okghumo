import { z } from "zod";
import { loadOperator } from "@/lib/kb/load";
import { chat } from "@/lib/ai/agent";

const Body = z.object({
  operatorId: z.string(),
  customerId: z.string().min(1).max(64),
  channel: z.enum(["chat", "voice"]).default("chat"),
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
  try {
    const kb = loadOperator(operatorId);
    return Response.json(await chat({ kb, ...rest }));
  } catch (e) {
    console.error(e);
    return Response.json({ error: "assistant unavailable" }, { status: 500 });
  }
}
