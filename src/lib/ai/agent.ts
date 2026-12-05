import type { OperatorKB } from "../kb/types";
import * as store from "../store";
import type { Channel } from "../store";
import { matchFaq, type FaqEntry } from "./faq";
import { systemPrompt, memoryNote } from "./system-prompt";
import { TOOLS, runTool, sourceLabel, type ToolCtx } from "./tools";
import { checkGrounding, SAFE_FALLBACK } from "./grounding";
import { getLLM, type Turn } from "./llm";

const MAX_STEPS = 8;

export interface ChatInput {
  kb: OperatorKB;
  customerId: string;
  channel: Channel;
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
  const today = new Date().toISOString().slice(0, 10);
  const last = messages[messages.length - 1].content;

  // 1. FAQ first: a common question gets the owner's approved answer word for word, no model call.
  const faqs: FaqEntry[] = [
    ...kb.faq.filter((f) => !f.expires_at || f.expires_at >= today).map((f) => ({ q: f.q, a: f.a, source: "listing" as const })),
    ...(await store.taughtAnswers(opId)).map((q) => ({ q: q.question, a: q.answer!, source: "taught" as const })),
  ];
  const hit = matchFaq(last, faqs);
  if (hit) {
    const sources = [`FAQ: ${hit.q}`];
    const tools = [{ name: "faq", input: { message: last }, output: { question: hit.q, answer: hit.a, source: hit.source } }];
    if (!preview) {
      const now = new Date().toISOString();
      await store.appendTurns(opId, customerId, channel, [
        { at: now, role: "customer", text: last },
        { at: now, role: "assistant", text: hit.a, tools, sources, flagged: [] },
      ]);
    }
    return { reply: hit.a, tools, sources, flagged: [], model: "faq (no AI)" };
  }

  // 2. Everything else: the AI desk. Messages we sent before the customer's first one (e.g. the
  // missed-call WhatsApp) go into the note, because models expect the conversation to open with the customer.
  let start = 0;
  while (start < messages.length && messages[start].role === "assistant") start++;
  const opening = messages.slice(0, start).map((m) => m.content);
  const turns: Turn[] = messages
    .slice(start)
    .map((m) => (m.role === "user" ? { role: "user", text: m.content } : { role: "assistant", text: m.content, toolCalls: [] }));
  const system = systemPrompt(kb, channel);
  const volatile =
    memoryNote(customer, today) + (opening.length ? `\nBefore the customer wrote, we sent them: ${opening.map((t) => `"${t}"`).join(" ")}` : "");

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
      { at: now, role: "customer", text: last },
      { at: now, role: "assistant", text: reply, tools: trace, sources, flagged },
    ]);
  }

  return { reply, tools: trace, sources, flagged, model: llm.name };
}
