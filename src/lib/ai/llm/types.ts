/**
 * Provider-neutral chat types. The agent loop speaks only these; each provider adapter
 * (Claude, Gemini/Groq via OpenAI-compatible API) translates.
 */

export interface ToolSpec {
  name: string;
  description: string;
  /** JSON Schema (object). Nullable fields use type: ["x", "null"]; adapters convert as needed. */
  schema: Record<string, unknown>;
}

export interface ToolCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
}

export type Turn =
  | { role: "user"; text: string }
  /** `raw` = the provider's original assistant content, replayed unchanged (Claude needs this). */
  | { role: "assistant"; text: string; toolCalls: ToolCall[]; raw?: unknown }
  | { role: "tool_results"; results: { id: string; name: string; content: string }[] };

export interface StepResult {
  text: string;
  toolCalls: ToolCall[];
  /** Provider refused or the answer can't be trusted → agent uses the safe fallback. */
  refused: boolean;
  raw?: unknown;
}

export interface LLM {
  name: string;
  step(args: { system: string; volatile: string; tools: ToolSpec[]; turns: Turn[] }): Promise<StepResult>;
}

/** Thrown for rate limits / quota (free tiers hit these). The route turns it into a clear message. */
export class LLMBusyError extends Error {}
