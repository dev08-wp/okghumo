"use client";

// Customer view v0: chat, or a typed "call" [SIMULATED] (real voice: Member 3, Web Speech API first).
// Right side shows the customer's WhatsApp [SIMULATED]: owner replies and recaps land here.
import { useCallback, useEffect, useState } from "react";
import { Badge, Sim, useOperator } from "./operator/ui";

type Msg = { role: "user" | "assistant"; content: string; sources?: string[] };
type Wa = { id: string; text: string; status: string; customerId: string };

export default function Home() {
  const [op, ops, choose] = useOperator();
  const [customerId, setCustomerId] = useState("demo-customer-1");
  const [channel, setChannel] = useState<"chat" | "voice">("chat");
  const [messages, setMessages] = useState<Msg[]>([]);
  const [whatsapp, setWhatsapp] = useState<Wa[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);

  const loadWa = useCallback(() => {
    if (!op) return;
    fetch(`/api/dashboard?operatorId=${op}`)
      .then((r) => r.json())
      .then((d) => setWhatsapp((d.outbox ?? []).filter((m: Wa) => m.customerId === customerId && m.status === "sent")));
  }, [op, customerId]);
  useEffect(() => {
    loadWa();
    const t = setInterval(loadWa, 4000);
    return () => clearInterval(t);
  }, [loadWa]);

  async function send() {
    if (!input.trim() || busy || !op) return;
    const next: Msg[] = [...messages, { role: "user", content: input.trim() }];
    setMessages(next);
    setInput("");
    setBusy(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          operatorId: op,
          customerId,
          channel,
          messages: next.map(({ role, content }) => ({ role, content })),
        }),
      });
      const data = await res.json();
      setMessages([...next, { role: "assistant", content: data.reply ?? "Error: " + JSON.stringify(data.error), sources: data.sources }]);
      loadWa();
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto grid h-screen max-w-5xl gap-4 p-4 md:grid-cols-[2fr_1fr]">
      <div className="flex min-h-0 flex-col gap-3">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-lg font-semibold">Customer view (CONCEPT demo)</h1>
          <a className="text-sm underline" href={`/operator?op=${op ?? ""}`}>
            Owner screen →
          </a>
        </header>
        <div className="flex flex-wrap gap-3 text-sm">
          <select className="rounded border px-2 py-1" value={op ?? ""} onChange={(e) => { choose(e.target.value); setMessages([]); }}>
            {ops.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
          <label>
            Customer id (same id = same memory):{" "}
            <input
              className="w-40 rounded border px-2 py-1"
              value={customerId}
              onChange={(e) => {
                setCustomerId(e.target.value);
                setMessages([]);
              }}
            />
          </label>
          <select className="rounded border px-2 py-1" value={channel} onChange={(e) => setChannel(e.target.value as "chat" | "voice")}>
            <option value="chat">💬 Chat</option>
            <option value="voice">📞 Call (typed, simulated)</option>
          </select>
        </div>
        <div className="flex-1 space-y-2 overflow-y-auto rounded border p-3">
          {channel === "voice" && messages.length === 0 && (
            <p className="text-xs text-gray-500">
              Call mode: the AI answers as on the phone (short, spoken style). Voice in/out is coming next. <Sim />
            </p>
          )}
          {messages.map((m, i) => (
            <div key={i} className={m.role === "user" ? "text-right" : ""}>
              <span className={`inline-block rounded-lg px-3 py-2 ${m.role === "user" ? "bg-blue-600 text-white" : "bg-gray-100 text-gray-900"}`}>
                {m.content}
              </span>
              {m.sources?.length ? <div className="text-xs text-gray-500">from: {m.sources.join(" · ")}</div> : null}
            </div>
          ))}
          {busy && <p className="text-sm text-gray-500">{channel === "voice" ? "ek second…" : "typing…"}</p>}
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <input
            className="flex-1 rounded border px-3 py-2"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask anything… (English / Hindi / Hinglish)"
          />
          <button className="rounded bg-black px-4 py-2 text-white" disabled={busy}>
            Send
          </button>
        </form>
      </div>

      <aside className="min-h-0 overflow-y-auto rounded border bg-green-50 p-3">
        <h2 className="mb-2 text-sm font-semibold">
          Customer&apos;s WhatsApp <Sim />
        </h2>
        {whatsapp.length === 0 && <p className="text-xs text-gray-500">Owner replies, recaps and reschedules show up here.</p>}
        {whatsapp.map((m) => (
          <div key={m.id} className="mb-2 rounded-lg bg-white p-2 text-sm shadow-sm">
            {m.text} <Badge color="green">✓✓</Badge>
          </div>
        ))}
      </aside>
    </main>
  );
}
