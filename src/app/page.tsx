"use client";

// Customer chat v0. TODO(friend): polish UI; TODO(member 3): add voice (Web Speech API first).
import { useState } from "react";

type Msg = { role: "user" | "assistant"; content: string };
const OPERATOR_ID = "concept-operator";

export default function Home() {
  const [customerId, setCustomerId] = useState("demo-customer-1");
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);

  async function send() {
    if (!input.trim() || busy) return;
    const next: Msg[] = [...messages, { role: "user", content: input.trim() }];
    setMessages(next);
    setInput("");
    setBusy(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ operatorId: OPERATOR_ID, customerId, channel: "chat", messages: next }),
      });
      const data = await res.json();
      setMessages([...next, { role: "assistant", content: data.reply ?? "Error: " + JSON.stringify(data.error) }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex h-screen max-w-xl flex-col gap-3 p-4">
      <header className="flex items-center justify-between">
        <h1 className="text-lg font-semibold">Front desk (CONCEPT demo)</h1>
        <a className="text-sm underline" href="/operator">
          Operator screen →
        </a>
      </header>
      <label className="text-sm">
        Customer id (same id = same memory):{" "}
        <input
          className="rounded border px-2 py-1"
          value={customerId}
          onChange={(e) => {
            setCustomerId(e.target.value);
            setMessages([]);
          }}
        />
      </label>
      <div className="flex-1 space-y-2 overflow-y-auto rounded border p-3">
        {messages.map((m, i) => (
          <p key={i} className={m.role === "user" ? "text-right" : ""}>
            <span
              className={`inline-block rounded-lg px-3 py-2 ${m.role === "user" ? "bg-blue-600 text-white" : "bg-gray-100 text-gray-900"}`}
            >
              {m.content}
            </span>
          </p>
        ))}
        {busy && <p className="text-sm text-gray-500">typing…</p>}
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
    </main>
  );
}
