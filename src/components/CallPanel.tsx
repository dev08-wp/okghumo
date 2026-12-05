"use client";

// Phone call with the desk, in the browser.
// Voice in/out uses ElevenLabs through our server routes when ELEVENLABS_API_KEY is set,
// and the browser's own speech engine otherwise. The key never reaches this file.
// Audio is only transcribed, never stored. The caller agrees to that before the mic opens.
import { useEffect, useRef, useState } from "react";

export type CallMsg = { role: "user" | "assistant"; content: string; sources?: string[] };
type Engine = "elevenlabs" | "browser";
type Phase = "idle" | "consent" | "ready" | "listening" | "thinking" | "speaking";

type SR = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start(): void;
  stop(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};
const speechRecognition = (): (new () => SR) | null => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

const FILLER = "Ek second, check karta hoon.";

export function CallPanel({
  operatorName,
  send,
}: {
  operatorName: string;
  /** Sends the conversation so far to the desk and returns its reply. */
  send: (messages: CallMsg[]) => Promise<CallMsg>;
}) {
  const [engine, setEngine] = useState<Engine>("browser");
  const [phase, setPhase] = useState<Phase>("idle");
  const [msgs, setMsgs] = useState<CallMsg[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const msgsRef = useRef<CallMsg[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const srRef = useRef<SR | null>(null);
  const fillerUrl = useRef<string | null>(null);
  const callId = useRef(0);

  useEffect(() => {
    fetch("/api/voice")
      .then((r) => r.json())
      .then((d) => setEngine(d.engine === "elevenlabs" ? "elevenlabs" : "browser"))
      .catch(() => {});
  }, []);

  const setAll = (m: CallMsg[]) => {
    msgsRef.current = m;
    setMsgs(m);
  };

  function stopSpeaking() {
    audioRef.current?.pause();
    audioRef.current = null;
    if (typeof window !== "undefined") window.speechSynthesis?.cancel();
  }

  function browserSpeak(text: string) {
    return new Promise<void>((resolve) => {
      const synth = window.speechSynthesis;
      if (!synth) return resolve();
      const u = new SpeechSynthesisUtterance(text);
      const voices = synth.getVoices();
      u.voice = voices.find((v) => v.lang === "hi-IN") ?? voices.find((v) => v.lang === "en-IN") ?? null;
      u.lang = u.voice?.lang ?? "en-IN";
      u.rate = 1;
      u.onend = () => resolve();
      u.onerror = () => resolve();
      synth.speak(u);
    });
  }

  async function ttsUrl(text: string): Promise<string | null> {
    const r = await fetch("/api/voice/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: text.slice(0, 600) }),
    });
    if (!r.ok) {
      if (r.status === 429) setNote("ElevenLabs free quota is used up, so the browser voice is speaking instead.");
      return null;
    }
    return URL.createObjectURL(await r.blob());
  }

  function playUrl(url: string) {
    return new Promise<void>((resolve) => {
      const a = new Audio(url);
      audioRef.current = a;
      a.onended = () => resolve();
      a.onerror = () => resolve();
      a.onpause = () => resolve();
      a.play().catch(() => resolve());
    });
  }

  async function speak(text: string, id: number) {
    stopSpeaking();
    setPhase("speaking");
    let url: string | null = null;
    if (engine === "elevenlabs") url = await ttsUrl(text).catch(() => null);
    if (id !== callId.current) return;
    if (url) await playUrl(url);
    else await browserSpeak(text);
    if (id === callId.current) setPhase((p) => (p === "speaking" ? "ready" : p));
  }

  async function speakFiller(id: number) {
    if (engine === "elevenlabs") {
      fillerUrl.current ??= await ttsUrl(FILLER).catch(() => null);
      if (id !== callId.current) return;
      if (fillerUrl.current) return playUrl(fillerUrl.current);
    }
    return browserSpeak(FILLER);
  }

  async function startCall() {
    const id = ++callId.current;
    const greeting = `Namaste! ${operatorName} se AI assistant bol raha hoon. Bataiye, main aapki kya madad karun?`;
    setNote(null);
    setAll([{ role: "assistant", content: greeting }]);
    await speak(greeting, id);
  }

  function endCall() {
    callId.current++;
    stopSpeaking();
    recRef.current?.stream.getTracks().forEach((t) => t.stop());
    recRef.current = null;
    srRef.current?.stop();
    srRef.current = null;
    setPhase("idle");
  }

  async function heard(text: string) {
    const id = callId.current;
    const clean = text.trim();
    if (!clean) {
      setNote("I didn't catch that. Tap and speak again.");
      setPhase("ready");
      return;
    }
    const next: CallMsg[] = [...msgsRef.current, { role: "user", content: clean }];
    setAll(next);
    setPhase("thinking");
    // Natural pause: if the desk needs more than a moment, say so instead of going silent.
    const filler = setTimeout(() => {
      if (id === callId.current) speakFiller(id);
    }, 1200);
    try {
      const reply = await send(next);
      clearTimeout(filler);
      if (id !== callId.current) return;
      setAll([...next, reply]);
      await speak(reply.content, id);
    } catch {
      clearTimeout(filler);
      if (id === callId.current) {
        setNote("The desk couldn't answer. Check the server logs or the LLM key.");
        setPhase("ready");
      }
    }
  }

  async function talk() {
    // Barge-in: tapping talk always cuts the desk off, like a real caller would.
    stopSpeaking();
    setNote(null);
    if (phase === "listening") {
      recRef.current?.stop();
      srRef.current?.stop();
      return;
    }
    if (engine === "elevenlabs" && typeof MediaRecorder !== "undefined") {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const rec = new MediaRecorder(stream);
        const chunks: Blob[] = [];
        rec.ondataavailable = (e) => chunks.push(e.data);
        rec.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          recRef.current = null;
          setPhase("thinking");
          const form = new FormData();
          form.append("audio", new Blob(chunks, { type: rec.mimeType || "audio/webm" }));
          const r = await fetch("/api/voice/stt", { method: "POST", body: form });
          const d = await r.json().catch(() => ({}));
          if (!r.ok) {
            setNote(r.status === 429 ? "ElevenLabs free quota is used up. Type below instead." : "Couldn't hear that. Try again or type below.");
            setPhase("ready");
            return;
          }
          heard(d.text ?? "");
        };
        recRef.current = rec;
        rec.start();
        setPhase("listening");
        return;
      } catch {
        setNote("Microphone blocked. Allow it in the browser, or type below.");
        return;
      }
    }
    const SRClass = speechRecognition();
    if (!SRClass) {
      setNote("This browser can't listen. Use Chrome, or type below.");
      return;
    }
    const sr = new SRClass();
    sr.lang = "hi-IN"; // Hindi model also handles Hinglish and Indian English reasonably
    sr.interimResults = false;
    sr.continuous = false;
    let got = "";
    sr.onresult = (e) => {
      got = Array.from(e.results)
        .map((r) => r[0].transcript)
        .join(" ");
    };
    sr.onerror = (e) => setNote(e.error === "not-allowed" ? "Microphone blocked. Allow it, or type below." : null);
    sr.onend = () => {
      srRef.current = null;
      if (got) heard(got);
      else setPhase((p) => (p === "listening" ? "ready" : p));
    };
    srRef.current = sr;
    sr.start();
    setPhase("listening");
  }

  const inCall = phase !== "idle" && phase !== "consent";
  const status = {
    idle: "",
    consent: "",
    ready: "Tap and speak",
    listening: engine === "elevenlabs" ? "Listening. Tap again when you're done." : "Listening…",
    thinking: "Checking…",
    speaking: "Desk is speaking. Tap to interrupt.",
  }[phase];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {phase === "idle" && (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 py-10 text-center">
          <p className="max-w-sm text-silt">Call {operatorName} the way a customer would. Speak Hindi, English or Hinglish.</p>
          <button
            onClick={() => setPhase("consent")}
            className="h-20 w-20 rounded-full bg-rapid text-white shadow-lg hover:brightness-95"
            aria-label={`Call ${operatorName}`}
          >
            <PhoneIcon />
          </button>
          <p className="text-xs text-silt">
            Voice: {engine === "elevenlabs" ? "ElevenLabs" : "this browser's built-in voice"}. This is a browser call, not a real phone line.
          </p>
        </div>
      )}

      {phase === "consent" && (
        <div className="m-auto max-w-sm space-y-3 rounded-lg border border-river/20 bg-white p-4">
          <h3 className="font-display text-lg font-semibold">Before the microphone opens</h3>
          <p className="text-sm">
            You&apos;ll talk to an AI assistant. Your voice is turned into text
            {engine === "elevenlabs" ? " by ElevenLabs" : " by your browser"} and the text is saved so the owner can follow up. The audio
            itself is not kept.
          </p>
          <div className="flex gap-2">
            <button onClick={startCall} className="rounded-md bg-river px-3 py-1.5 text-sm font-medium text-white">
              I agree, start the call
            </button>
            <button onClick={() => setPhase("idle")} className="rounded-md border border-river/25 px-3 py-1.5 text-sm">
              Not now
            </button>
          </div>
        </div>
      )}

      {inCall && (
        <>
          <ol className="flex-1 space-y-3 overflow-y-auto py-3" aria-live="polite">
            {msgs.map((m, i) => (
              <li key={i} className={m.role === "user" ? "text-right" : ""}>
                <span className="block text-xs text-silt">{m.role === "user" ? "You said" : "Desk"}</span>
                <span className={m.role === "user" ? "text-river" : "font-medium"}>{m.content}</span>
                {m.sources?.length ? <span className="block text-xs text-silt">Answered from {m.sources.join(", ")}</span> : null}
              </li>
            ))}
          </ol>
          {note && <p className="mb-2 rounded-md bg-jacket-wash px-3 py-1.5 text-sm">{note}</p>}
          <div className="flex flex-col items-center gap-2 border-t border-mist pt-4">
            <button
              onClick={talk}
              disabled={phase === "thinking"}
              aria-pressed={phase === "listening"}
              className={`h-20 w-20 rounded-full text-white disabled:opacity-50 ${phase === "listening" ? "listening bg-jacket" : "bg-river"}`}
              aria-label={phase === "listening" ? "Stop and send" : "Talk"}
            >
              <MicIcon />
            </button>
            <p className="h-5 text-sm text-silt">{status}</p>
            <form
              className="flex w-full gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!typed.trim() || phase === "thinking") return;
                stopSpeaking();
                heard(typed);
                setTyped("");
              }}
            >
              <input
                className="min-w-0 flex-1 rounded-md border border-river/25 bg-white px-3 py-1.5 text-sm"
                placeholder="Or type what you'd say"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
              />
              <button className="rounded-md border border-river/25 bg-white px-3 py-1.5 text-sm">Say it</button>
              <button type="button" onClick={endCall} className="rounded-md bg-danger px-3 py-1.5 text-sm font-medium text-white">
                End call
              </button>
            </form>
          </div>
        </>
      )}
    </div>
  );
}

const PhoneIcon = () => (
  <svg viewBox="0 0 24 24" className="mx-auto h-8 w-8" fill="currentColor" aria-hidden>
    <path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z" />
  </svg>
);
const MicIcon = () => (
  <svg viewBox="0 0 24 24" className="mx-auto h-8 w-8" fill="currentColor" aria-hidden>
    <path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11z" />
  </svg>
);
