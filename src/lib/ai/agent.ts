import Anthropic from "@anthropic-ai/sdk";
import type { OperatorKB } from "../kb/types";
import * as store from "../store";
import { systemPrompt, memoryNote } from "./system-prompt";
import { TOOLS, runTool, sourceLabel, type ToolCtx } from "./tools";
import { checkGrounding, SAFE_FALLBACK } from "./grounding";

type BetaMessageParam = Anthropic.Beta.Messages.BetaMessageParam;
type BetaToolResultBlockParam = Anthropic.Beta.Messages.BetaToolResultBlockParam;

const client = new Anthropic(); // reads ANTHROPIC_API_KEY on the server only
const MODEL = process.env.CLAUDE_MODEL ?? "claude-opus-5-5";
const EFFORT = (process.env.CLAUDE_EFFORT ?? "low") as "low" | "medium" | "high";
const MAX_STEPS = 8;

export interface ChatInput {
  kb: OperatorKB;
  customerId: string;
  channel: "chat" | "voice";
  /** Plain-text history from the client; last item must be the customer's new message. */
  messages: { role: "user" | "assistant"; content: string }[];
  /** "Ask the AI" preview on the listing form: no writes, nothing on the dashboard. */
  preview?: boolean;
}

export interface ChatOutput {
  reply: string;
  tools: { name: string; input: unknown; output: unknown }[];
  /** Where the facts in this reply came from, e.g. "Rafting › safety rules". */
  sources: string[];
  flagged: string[];
}

export async function chat({ kb, customerId, channel, messages, preview = false }: ChatInput): Promise<ChatOutput> {
  const opId = kb.operator.id;
  const customer = preview ? null : store.getOrCreateCustomer(opId, customerId);
  const ctx: ToolCtx = { kb, customerId, channel, preview };
  const trace: ChatOutput["tools"] = [];
  const convo: BetaMessageParam[] = messages.map((m) => ({ role: m.role, content: m.content }));
  const today = new Date().toISOString().slice(0, 10);

  let reply = "";
  for (let step = 0; step < MAX_STEPS; step++) {
    const res = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 2000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: EFFORT },
      system: [
        { type: "text", text: systemPrompt(kb, channel), cache_control: { type: "ephemeral" } },
        { type: "text", text: memoryNote(customer, today) },
      ],
      tools: TOOLS,
      messages: convo,
    });

    if (res.stop_reason === "refusal") {
      reply = SAFE_FALLBACK;
      break;
    }

    convo.push({ role: "assistant", content: res.content });
    const toolUses = res.content.filter((b) => b.type === "tool_use");

    if (res.stop_reason !== "tool_use" || toolUses.length === 0) {
      reply = res.content
        .filter((b) => b.type === "text")
        .map((b) => b.text)
        .join("\n")
        .trim();
      break;
    }

    const results: BetaToolResultBlockParam[] = toolUses.map((t) => {
      let output: unknown;
      try {
        output = runTool(t.name, t.input as Record<string, unknown>, ctx);
      } catch (e) {
        output = { error: String(e) };
      }
      trace.push({ name: t.name, input: t.input, output });
      return { type: "tool_result", tool_use_id: t.id, content: JSON.stringify(output) };
    });
    convo.push({ role: "user", content: results });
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
      store.addFollowUp(opId, customerId, "blocked_reply", `AI reply blocked (${flagged.join("; ")}): "${reply}"`, "normal");
    reply = SAFE_FALLBACK;
  }

  const sources = [
    ...new Set(trace.map((t) => sourceLabel(t.name, t.input as Record<string, unknown>, kb)).filter((s): s is string => !!s)),
  ];

  if (!preview) {
    const now = new Date().toISOString();
    store.appendTurns(opId, customerId, channel, [
      { at: now, role: "customer", text: messages[messages.length - 1].content },
      { at: now, role: "assistant", text: reply, tools: trace, sources, flagged },
    ]);
  }

  return { reply, tools: trace, sources, flagged };
}
