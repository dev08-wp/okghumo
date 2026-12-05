import type { LLM, StepResult, Turn } from "./types";

/**
 * TEST ONLY (LLM_PROVIDER=scripted): a fixed script, not an AI. It exercises the whole AI path
 * (agent loop, real tools, grounding check, storage, WhatsApp hooks) without any API key:
 *   1st step: calls get_operator_info + list_activities
 *   2nd step: if there are no listings → log_open_question (owner answers), else a fixed reply.
 * Every reply starts with "[test]" so nobody mistakes it for the real assistant.
 */
export function scriptedLLM(): LLM {
  return {
    name: "scripted (test only, not AI)",
    async step({ turns }): Promise<StepResult> {
      const lastUser = [...turns].reverse().find((t): t is Extract<Turn, { role: "user" }> => t.role === "user")?.text ?? "";
      const results = turns.filter((t): t is Extract<Turn, { role: "tool_results" }> => t.role === "tool_results");
      const id = (n: string) => `scripted-${n}-${results.length}`;
      if (results.length === 0)
        return {
          text: "",
          refused: false,
          toolCalls: [
            { id: id("info"), name: "get_operator_info", input: {} },
            { id: id("list"), name: "list_activities", input: {} },
          ],
        };
      if (results.length === 1) {
        const list = results[0].results.find((r) => r.name === "list_activities")?.content ?? "{}";
        let none = true;
        try {
          none = !((JSON.parse(list) as { activities?: unknown[] }).activities?.length ?? 0);
        } catch {
          /* unreadable tool output: treat as no listings */
        }
        if (none) return { text: "", refused: false, toolCalls: [{ id: id("log"), name: "log_open_question", input: { question: lastUser } }] };
        return { text: "[test] I checked our listings for you. The owner will confirm the details here.", refused: false, toolCalls: [] };
      }
      return { text: "[test] I don't have that information yet. The owner will reply to you here on WhatsApp.", refused: false, toolCalls: [] };
    },
  };
}
