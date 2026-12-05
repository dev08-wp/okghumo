import type { OperatorKB } from "../kb/types";
import * as store from "../store";
import { systemPrompt, memoryNote } from "./system-prompt";
import { TOOLS, runTool, sourceLabel, type ToolCtx } from "./tools";
import { checkGrounding, SAFE_FALLBACK } from "./grounding";
import { getLLM, type Turn } from "./llm";

const MAX_STEPS = 8;

export interface ChatInput {
  kb: OperatorKB;
  customerId: string;
  channel: "chat" | "voice";
  /** Plain-text history from the client; last item must be the customer's new message. */
  messages: { role: "user" | "assistant"; content: string }[];
  /** "Ask the AI" preview / evals: no writes, nothing on the dashboard. */
  preview?: boolean;
}

export interface ChatOutput {
  reply: string;
  tools: { name: string; input: unknown; output: unknown }[];
  /** Where the facts in this reply came from, e.g. "Rafting › safety rules". */
  sources: string[];
  flagged: string[];
  model: string;
}

export async function chat({ kb, customerId, channel, messages, preview = false }: ChatInput): Promise<ChatOutput> {
  const llm = getLLM();
  const opId = kb.operator.id;
  const customer = preview ? null : await store.getOrCreateCustomer(opId, customerId);
  const ctx: ToolCtx = { kb, customerId, channel, preview };
  const trace: ChatOutput["tools"] = [];
  const turns: Turn[] = messages.map((m) =>
    m.role === "user" ? { role: "user", text: m.content } : { role: "assistant", text: m.content, toolCalls: [] },
  );
  const today = new Date().toISOString().slice(0, 10);
  const system = systemPrompt(kb, channel);
  const volatile = memoryNote(customer, today);

  let reply = "";
  for (let step = 0; step < MAX_STEPS; step++) {
    const res = await llm.step({ system, volatile, tools: TOOLS, turns });
    if (res.refused) {
      reply = SAFE_FALLBACK;
      break;
    }
    turns.push({ role: "assistant", text: res.text, toolCalls: res.toolCalls, raw: res.raw });
    if (res.toolCalls.length === 0) {
      reply = res.text;
      break;
    }
    // Run tools one by one (they read-modify-write the store).
    const results: { id: string; name: string; content: string }[] = [];
    for (const t of res.toolCalls) {
      let output: unknown;
      try {
        output = await runTool(t.name, t.input, ctx);
      } catch (e) {
        output = { error: String(e) };
      }
      trace.push({ name: t.name, input: t.input, output });
      results.push({ id: t.id, name: t.name, content: JSON.stringify(output) });
    }
    turns.push({ role: "tool_results", results });
  }

  if (!reply) reply = SAFE_FALLBACK;

  // Grounding check against tool outputs + everything the customer said.
  const evidence = [
    ...trace.map((t) => JSON.stringify(t.output) + JSON.stringify(t.input)),
    ...messages.filter((m) => m.role === "user").map((m) => m.content),
    today,
  ];
  const g = checkGrounding(reply, evidence);
  const flagged = g.problems;
  if (!g.ok) {
    if (!preview)
      await store.addFollowUp(opId, customerId, "blocked_reply", `AI reply blocked (${flagged.join("; ")}): "${reply}"`, "normal");
    reply = SAFE_FALLBACK;
  }

  const sources = [
    ...new Set(trace.map((t) => sourceLabel(t.name, t.input as Record<string, unknown>, kb)).filter((s): s is string => !!s)),
  ];

  if (!preview) {
    const now = new Date().toISOString();
    await store.appendTurns(opId, customerId, channel, [
      { at: now, role: "customer", text: messages[messages.length - 1].content },
      { at: now, role: "assistant", text: reply, tools: trace, sources, flagged },
    ]);
  }

  return { reply, tools: trace, sources, flagged, model: llm.name };
}
