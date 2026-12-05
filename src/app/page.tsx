"use client";

// Customer view: be the customer. Main flow = the owner misses your call, the business
// messages you on WhatsApp, and you keep chatting (all simulated, no real phone or WhatsApp).
import { useCallback, useEffect, useState } from "react";
import { CallPanel, type CallMsg } from "@/components/CallPanel";
import { WhatsAppPhone } from "@/components/WhatsAppPhone";
import { Btn, Rise, RiverLine, Sim, TopBar, post, useOperator } from "./operator/ui";
import { STATIC_DEMO, withBase } from "@/lib/static/demo";

type Missed = { id: string; phone: string; at: string };
const FIRST_NUMBER = "0000000001"; // obviously made-up demo number

export default function Home() {
  const [op, ops, choose] = useOperator();
  const [mode, setMode] = useState<"whatsapp" | "call">("whatsapp");
  const [phone, setPhone] = useState(FIRST_NUMBER);
  const [missed, setMissed] = useState<Missed[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const opName = ops.find((o) => o.id === op)?.name ?? "the business";

  useEffect(() => {
    const u = new URLSearchParams(window.location.search).get("phone");
    if (u) setPhone(u); // eslint-disable-line react-hooks/set-state-in-effect -- read once from the URL
  }, []);

  const loadMissed = useCallback(() => {
    if (!op) return;
    fetch(`/api/dashboard?operatorId=${op}`)
      .then((r) => r.json())
      .then((d) => setMissed(d.missedCalls ?? []));
  }, [op]);
  useEffect(() => {
    loadMissed();
  }, [loadMissed]);

  const numbers = [...new Set([phone, ...missed.map((m) => m.phone)])];
  const clean = phone.replace(/[ -]/g, "");

  async function missCall() {
    setErr(null);
    setBusy(true);
    try {
      await post("/api/operator/action", { operatorId: op, action: "missed_call", phone: clean });
      setMode("whatsapp");
      loadMissed();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const askVoice = useCallback(
    async (msgs: CallMsg[]): Promise<CallMsg> => {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          operatorId: op,
          customerId: clean,
          channel: "voice",
          messages: msgs.map(({ role, content }) => ({ role, content })),
        }),
      });
      const data = await res.json();
      if (!data.reply) throw new Error(typeof data.error === "string" ? data.error : "no reply");
      return { role: "assistant", content: data.reply, sources: data.sources };
    },
    [op, clean],
  );

  return (
    <>
      <TopBar op={op} ops={ops} choose={choose} here="customer" />
      <main className="mx-auto grid w-full max-w-6xl flex-1 gap-8 px-4 py-8 lg:grid-cols-[1fr_380px_1fr] lg:items-start">
        <section className="space-y-5">
          <Rise>
            <h1 className="font-display text-4xl font-bold tracking-tight md:text-5xl">Be the customer</h1>
            <RiverLine className="mt-1" />
          </Rise>
          <Rise i={1}>
            <p className="text-silt">
              You call {opName} and nobody picks up. A moment later the business messages you on WhatsApp, and you carry on the conversation there.
            </p>
          </Rise>

          <Rise i={2} className="surface space-y-3 p-4">
            <label className="block text-sm">
              <span className="font-medium">Your phone number</span> <span className="text-silt">(made-up numbers only)</span>
              <input
                list="known-numbers"
                className="mt-1 block w-full rounded-lg border border-river/20 bg-white px-3 py-2 font-display tracking-wide"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
              <datalist id="known-numbers">
                {numbers.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
            </label>
            <Btn kind="act" className="w-full py-2.5" disabled={busy || !/^\+?[0-9][0-9 -]{3,18}$/.test(phone.trim())} onClick={missCall}>
              {busy ? "Calling…" : "Call the business (nobody answers)"}
            </Btn>
            <p className="flex items-center gap-2 text-xs text-silt">
              <Sim /> No real call or WhatsApp message. Same number next time = the business remembers you.
            </p>
            {err && <p className="text-sm text-danger">{err}</p>}
          </Rise>

          <Rise i={3}>
            <div role="tablist" aria-label="How you reach the business" className="inline-flex rounded-full border border-river/15 bg-white p-1 shadow-sm">
              {(
                [
                  ["whatsapp", "WhatsApp chat"],
                  ["call", STATIC_DEMO ? "Voice call (no AI in the demo)" : "Voice call (AI answers)"],
                ] as const
              ).map(([m, label]) => (
                <button
                  key={m}
                  role="tab"
                  aria-selected={mode === m}
                  onClick={() => setMode(m)}
                  className={`press rounded-full px-4 py-1 text-sm ${mode === m ? "bg-river text-white shadow" : "text-silt hover:text-river"}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </Rise>
        </section>

        <div className="rise" style={{ "--d": "180ms" } as React.CSSProperties}>
          {op &&
            (mode === "whatsapp" ? (
              <WhatsAppPhone key={`${op}-${clean}`} operatorId={op} operatorName={opName} customerId={clean} />
            ) : (
              <CallPanel key={`${op}-${clean}`} operatorName={opName} send={askVoice} />
            ))}
        </div>

        <aside className="rise space-y-4 text-sm" style={{ "--d": "260ms" } as React.CSSProperties}>
          <h2 className="font-display text-xl font-semibold">What happens</h2>
          <ol className="space-y-3">
            {[
              ["Missed call", "Nobody at the business picks up."],
              ["Instant WhatsApp", "The business messages you straight away, so you don't call a competitor."],
              ["FAQ first", "Common questions get the owner's approved answer, word for word."],
              STATIC_DEMO
                ? ["The owner for the rest", "This demo website has no AI: other questions go to the owner's Needs you list."]
                : ["AI for the rest", "Other questions are answered only from the listing. It says no when the rules say no."],
              ["Owner steps in", "Anything the desk doesn't know goes to the owner, whose reply lands in this chat."],
            ].map(([t, d], i) => (
              <li key={t} className="flex gap-3">
                <span className="num grid h-7 w-7 shrink-0 place-items-center rounded-full bg-river text-sm font-bold text-white">{i + 1}</span>
                <span>
                  <b>{t}.</b> <span className="text-silt">{d}</span>
                </span>
              </li>
            ))}
          </ol>
          <a href={withBase(`/operator?op=${op ?? ""}`)} className="inline-block text-rapid underline">
            Watch it on the owner&apos;s Today screen
          </a>
        </aside>
      </main>
    </>
  );
}
