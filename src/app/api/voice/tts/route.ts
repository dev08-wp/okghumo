import { z } from "zod";

// Text → speech via ElevenLabs. Key stays on the server. Free plan = limited characters/month,
// so replies are capped (voice replies are 1–2 sentences anyway).
const Body = z.object({ text: z.string().min(1).max(600) });

export async function POST(request: Request) {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) return Response.json({ error: "no_key" }, { status: 501 });
  const parsed = Body.safeParse(await request.json());
  if (!parsed.success) return Response.json({ error: "text required (max 600 chars)" }, { status: 400 });

  // Default voice = the one in ElevenLabs' API docs example. Pick an Indian-accent voice from your
  // ElevenLabs "My Voices" (premade voices work on the free plan) and set ELEVENLABS_VOICE_ID.
  const voice = process.env.ELEVENLABS_VOICE_ID || "JBFqnCBsd6RMkjVDRZzb";
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": key, "Content-Type": "application/json", Accept: "audio/mpeg" },
    body: JSON.stringify({
      text: parsed.data.text,
      model_id: process.env.ELEVENLABS_TTS_MODEL || "eleven_multilingual_v2",
      voice_settings: { stability: 0.5, similarity_boost: 0.75 },
    }),
  });
  if (res.status === 429 || res.status === 402) return Response.json({ error: "voice quota reached" }, { status: 429 });
  if (!res.ok || !res.body) return Response.json({ error: `tts failed (${res.status})` }, { status: 502 });
  return new Response(res.body, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" } });
}
