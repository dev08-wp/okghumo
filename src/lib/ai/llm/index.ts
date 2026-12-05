import { claudeLLM } from "./claude";
import { openAICompatLLM } from "./openai-compat";
import { scriptedLLM } from "./scripted";
import { offlineLLM } from "./offline";
import type { LLM } from "./types";

/**
 * LLM_PROVIDER = gemini (default, free tier) | groq (free tier) | claude (paid) | scripted (tests only, no AI).
 * The guardrails (rules engine, grounding check, holds) are code, so they work the same on every model.
 */
export function getLLM(): LLM {
  // Static demo (GitHub Pages): no AI key can be in a public page, so there is no AI.
  if (process.env.NEXT_PUBLIC_STATIC_DEMO === "1") return offlineLLM();
  const provider = (process.env.LLM_PROVIDER ?? "gemini").toLowerCase();
  if (provider === "claude") return claudeLLM();
  if (provider === "groq") return openAICompatLLM("groq");
  if (provider === "scripted") return scriptedLLM();
  return openAICompatLLM("gemini");
}

export * from "./types";
