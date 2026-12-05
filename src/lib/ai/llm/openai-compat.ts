import { LLMBusyError, type LLM, type ToolSpec, type Turn } from "./types";

/**
 * Free-tier providers through their OpenAI-compatible chat completions API.
 * - gemini: https://generativelanguage.googleapis.com/v1beta/openai/  (GEMINI_API_KEY, from Google AI Studio)
 * - groq:   https://api.groq.com/openai/v1                            (GROQ_API_KEY, from console.groq.com)
 * Plain fetch, server only. The key never reaches the browser.
 */
const PRESETS = {
  gemini: {
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    keyEnv: "GEMINI_API_KEY",
    // Stable Flash model listed on Google's model page (Dec 2026). Override with LLM_MODEL.
    model: "gemini-3.8-flash",
  },
  groq: {
    baseUrl: "https://api.groq.com/openai/v1",
    keyEnv: "GROQ_API_KEY",
    model: "openai/gpt-oss-120b",
  },
} as const;

/**
 * Gemini's OpenAI layer is stricter about JSON Schema than Claude: no type arrays, no
 * additionalProperties. Convert ["x","null"] → {type:"x", nullable:true} and drop the rest.
 */
export function toOpenAISchema(s: unknown): unknown {
  if (Array.isArray(s)) return s.map(toOpenAISchema);
  if (!s || typeof s !== "object") return s;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(s as Record<string, unknown>)) {
    if (k === "additionalProperties" || k === "strict") continue;
    if (k === "type" && Array.isArray(v)) {
      const types = v.filter((t) => t !== "null");
      out.type = types[0];
      if (types.length < v.length) out.nullable = true;
      continue;
    }
    out[k] = toOpenAISchema(v);
  }
  return out;
}

type OAMessage =
  | { role: "system" | "user"; content: string }
  | {
      role: "assistant";
      content: string | null;
      tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[];
    }
  | { role: "tool"; tool_call_id: string; name: string; content: string };

export function openAICompatLLM(provider: keyof typeof PRESETS): LLM {
  const p = PRESETS[provider];
  const key = process.env[p.keyEnv];
  const model = process.env.LLM_MODEL || p.model;

  const messages = (system: string, volatile: string, turns: Turn[]): OAMessage[] => [
    { role: "system", content: `${system}\n\n${volatile}` },
    ...turns.flatMap((t): OAMessage[] => {
      if (t.role === "user") return [{ role: "user", content: t.text }];
      if (t.role === "assistant")
        return [
          {
            role: "assistant",
            content: t.text || null,
            ...(t.toolCalls.length
              ? {
                  tool_calls: t.toolCalls.map((c) => ({
                    id: c.id,
                    type: "function" as const,
                    function: { name: c.name, arguments: JSON.stringify(c.input) },
                  })),
                }
              : {}),
          },
        ];
      return t.results.map((r) => ({ role: "tool" as const, tool_call_id: r.id, name: r.name, content: r.content }));
    }),
  ];

  const tools = (specs: ToolSpec[]) =>
    specs.map((t) => ({
      type: "function",
      function: { name: t.name, description: t.description, parameters: toOpenAISchema(t.schema) },
    }));

  return {
    name: `${provider}:${model}`,
    async step({ system, volatile, tools: specs, turns }) {
      if (!key) throw new Error(`${p.keyEnv} is not set`);
      const res = await fetch(`${p.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model,
          messages: messages(system, volatile, turns),
          tools: tools(specs),
          tool_choice: "auto",
          temperature: 0.2,
        }),
      });
      if (res.status === 429) throw new LLMBusyError(`${provider} free-tier limit reached`);
      if (!res.ok) throw new Error(`${provider} ${res.status}: ${(await res.text()).slice(0, 500)}`);
      const data = await res.json();
      const choice = data.choices?.[0];
      const msg = choice?.message ?? {};
      const toolCalls = (msg.tool_calls ?? []).map((c: { id?: string; function: { name: string; arguments: string } }, i: number) => {
        let input: Record<string, unknown> = {};
        try {
          input = JSON.parse(c.function.arguments || "{}");
        } catch {
          input = { _invalid_json: c.function.arguments };
        }
        return { id: c.id || `call_${Date.now()}_${i}`, name: c.function.name, input };
      });
      const refused = choice?.finish_reason === "content_filter";
      return { text: (msg.content ?? "").trim(), toolCalls, refused };
    },
  };
}
