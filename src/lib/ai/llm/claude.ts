import Anthropic from "@anthropic-ai/sdk";
import { LLMBusyError, type LLM, type ToolSpec, type Turn } from "./types";

type BetaMessageParam = Anthropic.Beta.Messages.BetaMessageParam;
type BetaTool = Anthropic.Beta.Messages.BetaTool;

/** Claude (paid). LLM_PROVIDER=claude, needs ANTHROPIC_API_KEY. */
export function claudeLLM(): LLM {
  const client = new Anthropic(); // ANTHROPIC_API_KEY, server only
  const model = process.env.LLM_MODEL || process.env.CLAUDE_MODEL || "claude-opus-5-5";
  const effort = (process.env.CLAUDE_EFFORT ?? "low") as "low" | "medium" | "high";

  const tools = (specs: ToolSpec[]): BetaTool[] =>
    specs.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: t.schema as BetaTool["input_schema"],
      strict: true,
    }));

  const messages = (turns: Turn[]): BetaMessageParam[] =>
    turns.map((t): BetaMessageParam => {
      if (t.role === "user") return { role: "user", content: t.text };
      if (t.role === "assistant")
        return { role: "assistant", content: (t.raw as BetaMessageParam["content"]) ?? t.text };
      return {
        role: "user",
        content: t.results.map((r) => ({ type: "tool_result" as const, tool_use_id: r.id, content: r.content })),
      };
    });

  return {
    name: `claude:${model}`,
    async step({ system, volatile, tools: specs, turns }) {
      let res;
      try {
        res = await client.beta.messages.create({
          model,
          max_tokens: 2000,
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          output_config: { effort },
          system: [
            { type: "text", text: system, cache_control: { type: "ephemeral" } },
            { type: "text", text: volatile },
          ],
          tools: tools(specs),
          messages: messages(turns),
        });
      } catch (e) {
        if (e instanceof Anthropic.RateLimitError) throw new LLMBusyError("Claude rate limit");
        throw e;
      }
      if (res.stop_reason === "refusal") return { text: "", toolCalls: [], refused: true };
      const toolCalls = res.content
        .filter((b) => b.type === "tool_use")
        .map((b) => ({ id: b.id, name: b.name, input: b.input as Record<string, unknown> }));
      const text = res.content
        .filter((b) => b.type === "text")
        .map((b) => b.text)
        .join("\n")
        .trim();
      return { text, toolCalls: res.stop_reason === "tool_use" ? toolCalls : [], refused: false, raw: res.content };
    },
  };
}
