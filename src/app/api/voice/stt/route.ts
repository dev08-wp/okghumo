// Speech → text via ElevenLabs Scribe (free plan includes Scribe hours). Key stays on the server.
// Audio is forwarded once for transcription and never stored by us.
const MAX_BYTES = 5 * 1024 * 1024; // ~a few minutes of compressed speech; plenty for one turn

export async function POST(request: Request) {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) return Response.json({ error: "no_key" }, { status: 501 });
  const form = await request.formData();
  const audio = form.get("audio");
  if (!(audio instanceof Blob) || audio.size === 0) return Response.json({ error: "no audio" }, { status: 400 });
  if (audio.size > MAX_BYTES) return Response.json({ error: "audio too long" }, { status: 413 });

  const body = new FormData();
  body.append("file", audio, "speech.webm");
  body.append("model_id", process.env.ELEVENLABS_STT_MODEL || "scribe_v2");
  // No language_code: auto-detect handles Hindi, English and Hinglish callers.
  const res = await fetch("https://api.elevenlabs.io/v1/speech-to-text", {
    method: "POST",
    headers: { "xi-api-key": key },
    body,
  });
  if (res.status === 429 || res.status === 402)
    return Response.json({ error: "voice quota reached" }, { status: 429 });
  if (!res.ok) return Response.json({ error: `stt failed (${res.status})` }, { status: 502 });
  const data = (await res.json()) as { text?: string; language_code?: string };
  return Response.json({ text: (data.text ?? "").trim(), language: data.language_code ?? null });
}
