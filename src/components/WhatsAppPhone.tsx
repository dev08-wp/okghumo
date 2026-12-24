"use client";

// [SIMULATED] The customer's WhatsApp chat with the business, on a phone screen.
// Messages go through the same desk as everything else: FAQ first, then the AI with its rules.
// Owner replies (from the owner screen) arrive here too.
import { useCallback, useEffect, useRef, useState } from "react";
import { STATIC_DEMO } from "@/lib/static/demo";

type Item = {
  at: string;
  from: "customer" | "business";
  kind: "customer" | "auto" | "desk" | "faq" | "ai" | "owner";
  text: string;
  sources?: string[];
};

const TAG: Record<Item["kind"], string> = {
  customer: "",
  auto: "Sent automatically after the missed call",
  desk: "Desk menu / ticket (no AI)",
  faq: "FAQ answer, word for word (no AI)",
  ai: STATIC_DEMO ? "Sent to the owner (no AI in the demo)" : "AI desk",
  owner: "Owner",
};
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

export function WhatsAppPhone({ operatorId, operatorName, customerId }: { operatorId: string; operatorName: string; customerId: string }) {
  const [thread, setThread] = useState<Item[]>([]);
  const [pendingText, setPendingText] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const r = await fetch(`/api/whatsapp?operatorId=${operatorId}&customerId=${encodeURIComponent(customerId)}`);
    if (r.ok) setThread((await r.json()).thread);
  }, [operatorId, customerId]);

  useEffect(() => {
    let alive = true;
    const tick = () => alive && load();
    tick();
    const t = setInterval(tick, 3000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [load]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [thread.length, pendingText]);

  async function send() {
    const text = input.trim();
    if (!text || pendingText) return;
    setInput("");
    setError(null);
    setPendingText(text);
    try {
      const history = thread.slice(-30).map((m) => ({ role: m.from === "customer" ? "user" : "assistant", content: m.text }));
      const r = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ operatorId, customerId, channel: "whatsapp", messages: [...history, { role: "user", content: text }] }),
      });
      const d = await r.json();
      if (!r.ok && !d.reply) setError(typeof d.error === "string" ? d.error : "The desk couldn't answer.");
      else if (r.status === 429) setError(d.reply);
      await load();
    } catch {
      setError("Couldn't reach the desk. Check your connection.");
    } finally {
      setPendingText(null);
    }
  }

  const initials =
    operatorName
      .split(/\s+/)
      .filter((w) => /^[A-Za-z]/.test(w))
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join("") || "B";

  return (
    <div className="mx-auto w-full max-w-[380px] rounded-[44px] bg-[#0b2a30] p-2.5 shadow-[0_40px_80px_-30px_rgb(14_59_67/0.7)]">
      <div className="relative flex h-[min(720px,78vh)] flex-col overflow-hidden rounded-[36px] bg-[#efe9e1]">
        {/* Chat header */}
        <div className="flex items-center gap-3 bg-river px-4 pb-3 pt-9 text-white">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-gradient-to-br from-rapid to-river-soft font-display font-bold ring-2 ring-white/15">
            {initials}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold leading-tight">{operatorName}</p>
            <p className="text-xs text-white/70">{pendingText ? "typing…" : "Business account · simulated"}</p>
          </div>
        </div>

        {/* Messages */}
        <div
          className="flex-1 space-y-2 overflow-y-auto px-3 py-3"
          style={{ backgroundImage: "radial-gradient(rgb(14 59 67 / 0.06) 1px, transparent 1px)", backgroundSize: "14px 14px" }}
          aria-live="polite"
        >
          <p className="mx-auto w-fit rounded-lg bg-white/80 px-3 py-1 text-center text-[11px] text-silt shadow-sm">
            Simulated chat. No real WhatsApp message is sent.
          </p>
          {thread.length === 0 && !pendingText && (
            <p className="mx-auto mt-6 max-w-[16rem] text-center text-sm text-silt">
              No messages yet. Press &quot;Call the business&quot; to get their first message after a missed call, or just write to them.
            </p>
          )}
          {thread.map((m, i) => (
            <Bubble key={`${m.at}-${i}`} m={m} />
          ))}
          {pendingText && (
            <>
              <Bubble m={{ at: new Date().toISOString(), from: "customer", kind: "customer", text: pendingText }} />
              <div className="enter w-fit rounded-2xl rounded-tl-sm bg-white px-3 py-2 shadow-sm" aria-label="Business is typing">
                <span className="wave flex h-4 items-center gap-1">
                  {[0, 1, 2].map((i) => (
                    <span key={i} className="h-2 w-2 rounded-full bg-silt/60" style={{ animationDelay: `${i * 150}ms` }} />
                  ))}
                </span>
              </div>
            </>
          )}
          <div ref={endRef} />
        </div>

        {error && <p className="mx-3 mb-1 rounded-lg bg-jacket px-3 py-1.5 text-sm text-white">{error}</p>}

        {/* Composer */}
        <form
          className="flex items-center gap-2 bg-[#efe9e1] px-2.5 pb-5 pt-2"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <input
            className="min-w-0 flex-1 rounded-full bg-white px-4 py-2.5 text-sm shadow-sm outline-none placeholder:text-silt/70 focus-visible:ring-2 focus-visible:ring-rapid"
            placeholder="Message"
            aria-label="Message"
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
          <button
            className="press grid h-11 w-11 shrink-0 place-items-center rounded-full bg-rapid text-white shadow disabled:opacity-50"
            disabled={!input.trim() || !!pendingText}
            aria-label="Send"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden>
              <path d="M3.4 20.4 21 12 3.4 3.6 3.4 10.2l12.6 1.8-12.6 1.8z" />
            </svg>
          </button>
        </form>
      </div>
    </div>
  );
}

function Bubble({ m }: { m: Item }) {
  const mine = m.from === "customer";
  return (
    <div className={`enter flex flex-col ${mine ? "items-end" : "items-start"}`}>
      <div
        className={`max-w-[85%] rounded-2xl px-3 py-1.5 text-sm shadow-sm ${mine ? "rounded-tr-sm bg-[#d8f0eb]" : "rounded-tl-sm bg-white"} ${m.kind === "owner" ? "border-l-4 border-jacket" : ""}`}
      >
        <p className="whitespace-pre-wrap">{m.text}</p>
        <p className="mt-0.5 text-right text-[10px] text-silt">
          {hhmm(m.at)}
          {mine && <span className="ml-1 text-rapid">✓✓</span>}
        </p>
      </div>
      {!mine && TAG[m.kind] && (
        <span className="mt-0.5 px-1 text-[10px] text-silt">
          {TAG[m.kind]}
          {m.kind === "ai" && m.sources?.length ? ` · from ${m.sources.join(", ")}` : ""}
        </span>
      )}
    </div>
  );
}
