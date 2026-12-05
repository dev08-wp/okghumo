"use client";

// Phone call with the desk, in the browser.
// Voice in/out uses ElevenLabs through our server routes when ELEVENLABS_API_KEY is set,
// and the browser's own speech engine otherwise. The key never reaches this file.
// Audio is only transcribed, never stored. The caller agrees to that before the mic opens.
import { useEffect, useRef, useState } from "react";

export type CallMsg = { role: "user" | "assistant"; content: string; sources?: string[] };
type Engine = "elevenlabs" | "browser";
type Phase = "idle" | "consent" | "ringing" | "ready" | "listening" | "thinking" | "speaking";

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

/** Indian-style "trin-trin" ring (400 + 450 Hz, two short bursts), made in the browser: no audio file. */
function ringTone(seconds: number): () => void {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return () => {};
  const ctx = new Ctx();
  const gain = ctx.createGain();
  gain.gain.value = 0;
  gain.connect(ctx.destination);
  for (const f of [400, 450]) {
    const o = ctx.createOscillator();
    o.frequency.value = f;
    o.connect(gain);
    o.start();
  }
  const t = ctx.currentTime;
  for (let c = 0; c * 3 < seconds; c++) {
    for (const [on, off] of [[0, 0.4], [0.6, 1.0]]) {
      gain.gain.setValueAtTime(0.08, t + c * 3 + on);
      gain.gain.setValueAtTime(0, t + c * 3 + off);
    }
  }
  return () => ctx.close();
}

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
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(0);

  useEffect(() => {
    if (!startedAt) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [startedAt]);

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
    setPhase("ringing");
    const stopRing = ringTone(3);
    await new Promise((r) => setTimeout(r, 2800));
    stopRing();
    if (id !== callId.current) return;
    setStartedAt(Date.now());
    setNow(Date.now());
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
    setStartedAt(null);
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

  const inCall = phase !== "idle" && phase !== "consent" && phase !== "ringing";
  const status = {
    idle: "",
    consent: "",
    ringing: "",
    ready: "Tap and speak",
    listening: engine === "elevenlabs" ? "Listening. Tap again when you're done." : "Listening…",
    thinking: "Checking…",
    speaking: "Desk is speaking. Tap to interrupt.",
  }[phase];
  const secs = startedAt ? Math.max(0, Math.floor((now - startedAt) / 1000)) : 0;
  const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  const initials = operatorName
    .split(/\s+/)
    .filter((w) => /^[A-Za-z]/.test(w))
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");

  return (
    <div className="mx-auto w-full max-w-[380px] rounded-[44px] bg-[#0b2a30] p-2.5 shadow-[0_40px_80px_-30px_rgb(14_59_67/0.7)]">
      <div className="relative flex h-[min(720px,78vh)] flex-col overflow-hidden rounded-[36px] bg-gradient-to-b from-river via-[#123f47] to-[#0b2a30] text-white">
        <div className="mx-auto mt-2 h-6 w-28 rounded-full bg-black/60" aria-hidden />

        {/* Caller card: who you're calling and what's happening */}
        <div className="flex flex-col items-center px-6 pt-6 text-center">
          <div className="relative grid h-24 w-24 place-items-center">
            {phase === "ringing" && (
              <>
                <span className="ring absolute inset-0 rounded-full bg-rapid/50" />
                <span className="ring ring-2 absolute inset-0 rounded-full bg-rapid/50" />
              </>
            )}
            <span className="relative grid h-24 w-24 place-items-center rounded-full bg-gradient-to-br from-rapid to-river font-display text-3xl font-bold ring-4 ring-white/10">
              {initials || "AI"}
            </span>
          </div>
          <p className="mt-3 font-display text-xl font-semibold leading-tight">{operatorName}</p>
          <p className="h-5 text-sm text-white/70">
            {phase === "idle" && "Tap the green button to call"}
            {phase === "consent" && "Before we connect"}
            {phase === "ringing" && "Ringing…"}
            {inCall && <span className="num">AI desk · {clock}</span>}
          </p>
          {inCall && <Wave active={phase === "listening" || phase === "speaking"} tone={phase === "listening" ? "jacket" : "rapid"} />}
        </div>

        {phase === "consent" && (
          <div className="enter mx-4 mt-6 space-y-3 rounded-2xl bg-white p-4 text-river">
            <h3 className="font-display text-lg font-semibold">Before the microphone opens</h3>
            <p className="text-sm">
              You&apos;ll talk to an AI assistant. Your voice is turned into text
              {engine === "elevenlabs" ? " by ElevenLabs" : " by your browser"} and the text is saved so the owner can follow up. The audio itself is
              not kept.
            </p>
            <div className="flex gap-2">
              <button onClick={startCall} className="press rounded-lg bg-river px-3 py-1.5 text-sm font-medium text-white">
                I agree, call now
              </button>
              <button onClick={() => setPhase("idle")} className="press rounded-lg border border-river/25 px-3 py-1.5 text-sm">
                Not now
              </button>
            </div>
          </div>
        )}

        {inCall ? (
          <ol className="mt-4 flex-1 space-y-2.5 overflow-y-auto px-4 pb-2" aria-live="polite">
            {msgs.map((m, i) => (
              <li key={i} className={`enter flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}>
                <span
                  className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${m.role === "user" ? "rounded-br-sm bg-white text-river" : "rounded-bl-sm bg-white/12 backdrop-blur"}`}
                >
                  {m.content}
                </span>
                {m.sources?.length ? <span className="mt-0.5 text-[11px] text-white/55">from {m.sources.join(", ")}</span> : null}
              </li>
            ))}
            {phase === "thinking" && <li className="text-sm text-white/60">Checking…</li>}
          </ol>
        ) : (
          <div className="flex-1" />
        )}

        {note && <p className="mx-4 mb-2 rounded-xl bg-jacket/90 px-3 py-1.5 text-sm">{note}</p>}

        <div className="flex flex-col items-center gap-2 px-4 pb-6 pt-3">
          {phase === "idle" && (
            <>
              <button
                onClick={() => setPhase("consent")}
                className="press grid h-16 w-16 place-items-center rounded-full bg-[#22c55e] shadow-lg shadow-black/30 hover:brightness-110"
                aria-label={`Call ${operatorName}`}
              >
                <PhoneIcon />
              </button>
              <p className="text-xs text-white/60">
                Browser call, not a real phone line · voice: {engine === "elevenlabs" ? "ElevenLabs" : "browser"}
              </p>
            </>
          )}
          {phase === "ringing" && (
            <button onClick={endCall} className="press grid h-16 w-16 place-items-center rounded-full bg-danger" aria-label="Cancel call">
              <PhoneIcon down />
            </button>
          )}
          {inCall && (
            <>
              <p className="h-5 text-sm text-white/70">{status}</p>
              <div className="flex items-center gap-8">
                <span className="w-14" />
                <button
                  onClick={talk}
                  disabled={phase === "thinking"}
                  aria-pressed={phase === "listening"}
                  className={`press grid h-20 w-20 place-items-center rounded-full disabled:opacity-50 ${phase === "listening" ? "listening bg-jacket" : "bg-white text-river"}`}
                  aria-label={phase === "listening" ? "Stop and send" : "Talk"}
                >
                  <MicIcon />
                </button>
                <button onClick={endCall} className="press grid h-14 w-14 place-items-center rounded-full bg-danger" aria-label="End call">
                  <PhoneIcon down />
                </button>
              </div>
              <form
                className="mt-2 flex w-full gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!typed.trim() || phase === "thinking") return;
                  stopSpeaking();
                  heard(typed);
                  setTyped("");
                }}
              >
                <input
                  className="min-w-0 flex-1 rounded-full border border-white/15 bg-white/10 px-4 py-2 text-sm placeholder:text-white/50"
                  placeholder="Or type what you'd say"
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                />
                <button className="press rounded-full bg-white/15 px-4 text-sm">Say</button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Wave({ active, tone }: { active: boolean; tone: "jacket" | "rapid" }) {
  return (
    <div className={`mt-3 flex h-8 items-center gap-1 ${active ? "wave" : ""}`} aria-hidden>
      {[0.5, 0.9, 0.6, 1, 0.7, 0.95, 0.55].map((h, i) => (
        <span
          key={i}
          className={`w-1.5 rounded-full transition-all ${tone === "jacket" ? "bg-jacket" : "bg-rapid"} ${active ? "" : "opacity-30"}`}
          style={{ height: `${active ? h * 32 : 4}px`, animationDelay: `${i * 110}ms` }}
        />
      ))}
    </div>
  );
}

const PhoneIcon = ({ down = false }: { down?: boolean }) => (
  <svg viewBox="0 0 24 24" className={`mx-auto h-7 w-7 ${down ? "rotate-[135deg]" : ""}`} fill="currentColor" aria-hidden>
    <path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z" />
  </svg>
);
const MicIcon = () => (
  <svg viewBox="0 0 24 24" className="mx-auto h-8 w-8" fill="currentColor" aria-hidden>
    <path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11z" />
  </svg>
);
