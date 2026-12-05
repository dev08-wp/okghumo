"use client";

// Customer view: call or chat with the desk as a customer would.
// Right side is the customer's WhatsApp (simulated): owner replies, recaps and reschedules land there.
import { useCallback, useEffect, useState } from "react";
import { CallPanel, type CallMsg } from "@/components/CallPanel";
import { Rise, RiverLine, Sim, TopBar, useOperator } from "./operator/ui";

type Wa = { id: string; text: string; status: string; customerId: string; createdAt?: string };

export default function Home() {
  const [op, ops, choose] = useOperator();
  const [customerId, setCustomerId] = useState("demo-customer-1");
  const [mode, setMode] = useState<"call" | "chat">("call");
  const [messages, setMessages] = useState<CallMsg[]>([]);
  const [whatsapp, setWhatsapp] = useState<Wa[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [callKey, setCallKey] = useState(0);
  const opName = ops.find((o) => o.id === op)?.name ?? "the operator";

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

  const ask = useCallback(
    async (msgs: CallMsg[], channel: "chat" | "voice"): Promise<CallMsg> => {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          operatorId: op,
          customerId,
          channel,
          // The call's fixed greeting is shown to the caller but isn't part of the model conversation.
          messages: msgs.filter((m, i) => !(i === 0 && m.role === "assistant")).map(({ role, content }) => ({ role, content })),
        }),
      });
      const data = await res.json();
      loadWa();
      if (!data.reply) throw new Error(typeof data.error === "string" ? data.error : "no reply");
      return { role: "assistant", content: data.reply, sources: data.sources };
    },
    [op, customerId, loadWa],
  );

  async function sendChat() {
    if (!input.trim() || busy || !op) return;
    const next: CallMsg[] = [...messages, { role: "user", content: input.trim() }];
    setMessages(next);
    setInput("");
    setBusy(true);
    try {
      setMessages([...next, await ask(next, "chat")]);
    } catch (e) {
      setMessages([...next, { role: "assistant", content: `The desk couldn't answer (${e instanceof Error ? e.message : e}).` }]);
    } finally {
      setBusy(false);
    }
  }

  const reset = () => {
    setMessages([]);
    setCallKey((k) => k + 1);
  };

  return (
    <>
      <TopBar
        op={op}
        ops={ops}
        choose={(id) => {
          choose(id);
          reset();
        }}
        here="customer"
      />
      <main className="mx-auto grid w-full max-w-6xl flex-1 gap-8 px-4 py-8 md:grid-cols-[3fr_2fr]">
        <section className="flex min-h-[70vh] flex-col">
          <Rise>
            <h1 className="font-display text-4xl font-bold tracking-tight md:text-5xl">Be the customer</h1>
            <RiverLine className="mt-1" />
          </Rise>
          <Rise i={1}>
            <p className="mb-4 mt-2 text-silt">
              Call or message the desk. Everything you say shows up on the owner&apos;s Today screen, like a real enquiry.
            </p>
          </Rise>
          <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
            <div role="tablist" aria-label="How to reach the desk" className="inline-flex rounded-full border border-river/15 bg-white p-1 shadow-sm">
              {(["call", "chat"] as const).map((m) => (
                <button
                  key={m}
                  role="tab"
                  aria-selected={mode === m}
                  onClick={() => setMode(m)}
                  className={`press rounded-full px-4 py-1 ${mode === m ? "bg-river text-white shadow" : "text-silt hover:text-river"}`}
                >
                  {m === "call" ? "Call" : "Chat"}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2">
              <span className="text-silt">Your name</span>
              <input
                className="w-36 rounded-full border border-river/15 bg-white px-3 py-1 shadow-sm"
                value={customerId}
                onChange={(e) => {
                  setCustomerId(e.target.value);
                  reset();
                }}
              />
            </label>
            <span className="text-xs text-silt">Same name next time = the desk remembers you.</span>
          </div>

          {mode === "call" ? (
            <div className="rise py-2" style={{ "--d": "180ms" } as React.CSSProperties}>
              <CallPanel key={`${op}-${customerId}-${callKey}`} operatorName={opName} send={(m) => ask(m, "voice")} />
            </div>
          ) : (
            <div className="surface flex min-h-[60vh] flex-1 flex-col px-4">
              <>
                <ol className="flex-1 space-y-3 overflow-y-auto py-3" aria-live="polite">
                  {messages.length === 0 && <li className="text-silt">Ask about a trip, a date, prices or rules, in any language.</li>}
                  {messages.map((m, i) => (
                    <li key={i} className={m.role === "user" ? "flex flex-col items-end" : ""}>
                      <span
                        className={`enter inline-block max-w-[85%] rounded-2xl px-3.5 py-2 ${m.role === "user" ? "rounded-br-sm bg-river text-white" : "rounded-bl-sm bg-glacier"}`}
                      >
                        {m.content}
                      </span>
                      {m.sources?.length ? <span className="block text-xs text-silt">Answered from {m.sources.join(", ")}</span> : null}
                    </li>
                  ))}
                  {busy && <li className="text-sm text-silt">Checking…</li>}
                </ol>
                <form
                  className="flex gap-2 border-t border-mist py-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    sendChat();
                  }}
                >
                  <input
                    className="min-w-0 flex-1 rounded-full border border-river/20 px-4 py-2"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Type a message"
                    aria-label="Message"
                  />
                  <button className="press rounded-full bg-river px-5 py-2 font-medium text-white disabled:opacity-40" disabled={busy || !input.trim()}>
                    Send
                  </button>
                </form>
              </>
            </div>
          )}
        </section>

        <aside className="flex flex-col">
          <h2 className="mb-2 flex items-center gap-2 font-display text-lg font-semibold">
            Your WhatsApp <Sim />
          </h2>
          <div className="surface flex-1 overflow-hidden bg-[#efe7dd] p-3">
            {whatsapp.length === 0 ? (
              <p className="rounded-md bg-white/70 p-2 text-sm text-silt">
                When the owner answers a question the desk couldn&apos;t, or a trip is rescheduled, the message arrives here.
              </p>
            ) : (
              <ul className="space-y-2">
                {whatsapp.map((m) => (
                  <li key={m.id} className="enter max-w-[90%] rounded-xl rounded-tl-sm bg-white p-2.5 text-sm shadow-sm">
                    <span className="block text-xs font-semibold text-rapid">{opName}</span>
                    {m.text}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </main>
    </>
  );
}
