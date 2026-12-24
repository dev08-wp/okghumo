import type { LLM, StepResult, Turn } from "./types";

/**
 * NO AI (static demo on GitHub Pages). An API key can never be put in a public page, so when the
 * FAQ and the desk menu can't answer, this sends the question to the owner's "Needs you" list
 * (log_open_question) and tells the customer so. Honest, and nobody is left without a reply.
 * No digits in the text: the grounding check only allows numbers a tool or the customer said.
 */
export function offlineLLM(): LLM {
  return {
    name: "no AI (static demo)",
    async step({ turns }): Promise<StepResult> {
      const lastUser = [...turns].reverse().find((t): t is Extract<Turn, { role: "user" }> => t.role === "user")?.text ?? "";
      const asked = turns.some((t) => t.role === "tool_results");
      if (!asked)
        return { text: "", refused: false, toolCalls: [{ id: "offline-log", name: "log_open_question", input: { question: lastUser } }] };
      return {
        text: "I don't have an approved answer for that yet, so I've sent your question to the owner. They'll reply to you right here. You can also ask to talk to a person any time.",
        refused: false,
        toolCalls: [],
      };
    },
  };
}
