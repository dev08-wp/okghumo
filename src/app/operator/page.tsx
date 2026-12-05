"use client";

// Owner screen: "the whole Saturday on one screen at 8 pm". Phone-first (owner is by the river).
// Every number is counted from real events in the store. No data → "—".
import { useCallback, useEffect, useState } from "react";
import type { dashboard, Stage } from "@/lib/store";
import type { Settings } from "./types";
import { Badge, Btn, OperatorNav, Section, Sim, post, useOperator } from "./ui";

type Data = ReturnType<typeof dashboard> & {
  operator: { id: string; name: string };
  settings: Settings;
  activities: { id: string; name: string; last_checked: string | null }[];
};

const STAGE_COLOR: Record<Stage, string> = {
  enquiry: "gray",
  qualified: "blue",
  held: "amber",
  confirmed: "green",
  done: "green",
  cancelled: "red",
  lost: "red",
};
const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const n = (x: number | undefined) => (x === undefined ? "—" : x);

export default function Operator() {
  const [op, ops, choose] = useOperator();
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!op) return;
    fetch(`/api/dashboard?operatorId=${op}`)
      .then((r) => r.json())
      .then(setData);
  }, [op]);

  useEffect(() => {
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [load]);

  const act = async (body: Record<string, unknown>) => {
    setErr(null);
    try {
      await post("/api/operator/action", { operatorId: op, ...body });
      load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  if (!data || !op) return <p className="p-6">Loading…</p>;

  const slotName = (slotId: string) => {
    const s = data.slots.find((x) => x.id === slotId);
    const a = data.activities.find((x) => x.id === s?.activity_id);
    return s ? `${a?.name ?? s.activity_id} · ${s.start.replace("T", " ")}` : slotId;
  };
  const customerName = (id: string) => data.customers.find((c) => c.id === id)?.name ?? id;
  const nyn = data.needsYouNow;
  const nynCount = nyn.followUps.length + nyn.questionGroups.length + nyn.expiringHolds.length + nyn.drafts.length;

  return (
    <main className="mx-auto max-w-6xl space-y-4 bg-gray-50 p-3 md:p-6">
      <header className="space-y-2">
        <h1 className="text-xl font-bold">{data.operator.name}: today</h1>
        <OperatorNav op={op} ops={ops} choose={choose} here="dashboard" />
        {err && <p className="rounded bg-red-100 p-2 text-sm text-red-800">{err}</p>}
      </header>

      {/* Counts + funnel */}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {[
          ["Calls", data.counts.calls],
          ["Chats", data.counts.chats],
          ["AI replies", data.counts.ai_replies],
          ["Replies blocked by safety check", data.counts.blocked_replies],
        ].map(([label, v]) => (
          <div key={label} className="rounded-xl border bg-white p-3">
            <div className="text-2xl font-bold">{n(v as number)}</div>
            <div className="text-xs text-gray-600">{label}</div>
          </div>
        ))}
      </div>
      <Section title="Funnel">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {(Object.keys(data.funnel) as Stage[]).map((s, i) => (
            <span key={s} className="flex items-center gap-1">
              {i > 0 && i < 5 && <span className="text-gray-400">→</span>}
              {i === 5 && <span className="ml-2 text-gray-400">|</span>}
              <Badge color={STAGE_COLOR[s]}>
                {s} {data.funnel[s]}
              </Badge>
            </span>
          ))}
        </div>
        <p className="mt-1 text-xs text-gray-500">lost = seats were held but the hold expired without confirmation</p>
      </Section>

      {/* Needs you now */}
      <Section title={`⚠ Needs you now (${nynCount})`} tone={nynCount ? "alert" : undefined}>
        {nynCount === 0 && <p className="text-sm text-gray-600">Nothing needs you right now.</p>}
        <div className="space-y-3">
          {nyn.followUps.map((f) => (
            <div key={f.id} className="rounded border bg-white p-2 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Badge color={f.urgency === "urgent" ? "red" : "amber"}>{f.urgency}</Badge>
                <Badge>{f.kind.replace("_", " ")}</Badge>
                <b>{customerName(f.customerId)}</b>
                <span className="text-gray-500">{time(f.createdAt)}</span>
              </div>
              <p className="my-1">{f.reason}</p>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  className="rounded border px-1 py-0.5"
                  value={f.owner ?? ""}
                  onChange={(e) => act({ action: "assign_followup", followUpId: f.id, owner: e.target.value || null })}
                >
                  <option value="">Unassigned</option>
                  {data.settings.staff.map((s) => (
                    <option key={s.name}>{s.name}</option>
                  ))}
                </select>
                <Btn onClick={() => act({ action: "close_followup", followUpId: f.id })}>Done</Btn>
              </div>
            </div>
          ))}

          {nyn.questionGroups.map((g) => (
            <QuestionGroup key={g.questions[0].id} g={g} customerName={customerName} act={act} />
          ))}

          {nyn.expiringHolds.map((h) => (
            <div key={h.id} className="flex flex-wrap items-center gap-2 rounded border bg-white p-2 text-sm">
              <Badge color="amber">hold expiring</Badge>
              <b>{customerName(h.customerId)}</b> {h.seats} seats · {slotName(h.slotId)} · expires {h.expiresAt && time(h.expiresAt)}
              <Btn kind="primary" onClick={() => act({ action: "confirm_hold", holdId: h.id })}>
                Deposit paid → confirm
              </Btn>
              <Sim />
            </div>
          ))}

          {nyn.drafts.map((m) => (
            <Draft key={m.id} m={m} customerName={customerName} act={act} />
          ))}
        </div>
      </Section>

      <div className="grid gap-4 md:grid-cols-2">
        {/* Slots */}
        <Section title="Slots & seats (live)">
          {data.slots.length === 0 && <p className="text-sm text-gray-500">No slots yet. Add them under Listings.</p>}
          <div className="space-y-2">
            {data.slots.map((s) => (
              <div key={s.id} className="rounded border p-2 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <b>{slotName(s.id)}</b>
                  {s.status === "cancelled" ? (
                    <Badge color="red">cancelled{s.cancel_reason ? `: ${s.cancel_reason}` : ""}</Badge>
                  ) : (
                    <Badge color={s.seats_left ? "green" : "red"}>{s.seats_left} seats left</Badge>
                  )}
                </div>
                {s.status === "open" && (
                  <div className="mt-1 flex flex-wrap gap-2">
                    <Btn
                      onClick={() => {
                        const seats = Number(prompt("Seats booked on Bucketlistt / another app?", "1"));
                        if (seats > 0) act({ action: "external_booking", slotId: s.id, seats });
                      }}
                    >
                      + Booking from Bucketlistt
                    </Btn>
                    <Sim />
                    <Btn
                      kind="danger"
                      onClick={() => {
                        const reason = prompt("Why is this slot cancelled? (customers will see this)");
                        if (reason !== null) act({ action: "cancel_slot", slotId: s.id, reason });
                      }}
                    >
                      Cancel slot → reschedule everyone
                    </Btn>
                  </div>
                )}
              </div>
            ))}
          </div>
        </Section>

        {/* Holds = what was promised */}
        <Section title="Promised: held & confirmed seats">
          {data.holds.length === 0 && <p className="text-sm text-gray-500">—</p>}
          <div className="space-y-1">
            {data.holds.map((h) => (
              <div key={h.id} className="flex flex-wrap items-center gap-2 text-sm">
                <Badge color={h.state === "confirmed" ? "green" : h.state === "held" ? "amber" : "red"}>
                  {h.state.replace("_", " ")}
                </Badge>
                <b>{customerName(h.customerId)}</b> {h.seats} · {slotName(h.slotId)}
                {h.state === "held" && (
                  <>
                    <span className="text-gray-500">until {h.expiresAt && time(h.expiresAt)}</span>
                    <Btn onClick={() => act({ action: "confirm_hold", holdId: h.id })}>Confirm</Btn>
                    <Btn onClick={() => act({ action: "release_hold", holdId: h.id })}>Release</Btn>
                  </>
                )}
              </div>
            ))}
          </div>
        </Section>
      </div>

      {/* Customers */}
      <Section title={`Customers (${data.customers.length})`}>
        {data.customers.length === 0 && <p className="text-sm text-gray-500">—</p>}
        <div className="space-y-2">
          {data.customers.map((c) => {
            const enq = data.enquiries.find((e) => e.customerId === c.id);
            const msgs = data.outbox.filter((m) => m.customerId === c.id);
            return (
              <details key={c.id} className="rounded border p-2 text-sm">
                <summary className="flex cursor-pointer flex-wrap items-center gap-2">
                  <Badge color={STAGE_COLOR[c.stage]}>{c.stage}</Badge>
                  <b>{c.name ?? c.id}</b>
                  {enq && <Badge>{enq.channel === "voice" ? "📞 call" : "💬 chat"}</Badge>}
                  <span className="text-gray-600">
                    {[c.profile.activity_id, c.profile.date, c.profile.group_size && `group ${c.profile.group_size}`]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </summary>
                {c.history.length > 0 && (
                  <div className="mt-2">
                    <div className="text-xs font-semibold text-gray-500">Memory changes</div>
                    <ul className="ml-4 list-disc">
                      {c.history.map((h, i) => (
                        <li key={i}>
                          {h.field}: {JSON.stringify(h.from)} → {JSON.stringify(h.to)}{" "}
                          <span className="text-gray-400">{time(h.at)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {enq && (
                  <div className="mt-2 space-y-1">
                    <div className="text-xs font-semibold text-gray-500">Conversation</div>
                    {enq.turns.map((t, i) => (
                      <div key={i} className={t.role === "customer" ? "" : "ml-4 border-l-2 pl-2"}>
                        <b>{t.role === "customer" ? "Customer" : "AI"}:</b> {t.text}
                        {t.sources?.length ? (
                          <div className="text-xs text-gray-500">Answered from: {t.sources.join(" · ")}</div>
                        ) : t.role === "assistant" ? (
                          <div className="text-xs text-gray-400">No operator facts used</div>
                        ) : null}
                        {t.flagged?.length ? <div className="text-xs text-red-600">Blocked: {t.flagged.join("; ")}</div> : null}
                      </div>
                    ))}
                  </div>
                )}
                {msgs.length > 0 && (
                  <div className="mt-2">
                    <div className="text-xs font-semibold text-gray-500">
                      WhatsApp <Sim />
                    </div>
                    {msgs.map((m) => (
                      <div key={m.id}>
                        <Badge color={m.status === "sent" ? "green" : "amber"}>{m.status}</Badge> {m.text}
                      </div>
                    ))}
                  </div>
                )}
              </details>
            );
          })}
        </div>
      </Section>

      {data.answered.length > 0 && (
        <Section title="Answered questions">
          {data.answered.map((q) => (
            <div key={q.id} className="text-sm">
              <Badge color={q.mode === "teach" ? "green" : "gray"}>{q.mode === "teach" ? "AI learned" : "this customer only"}</Badge>{" "}
              “{q.question}” → {q.answer} {q.expiresAt && <span className="text-gray-500">(until {q.expiresAt.slice(0, 10)})</span>}
            </div>
          ))}
        </Section>
      )}

      <Section title="Listings last checked">
        <div className="flex flex-wrap gap-2 text-sm">
          {data.activities.length === 0 && <span className="text-gray-500">No listings yet.</span>}
          {data.activities.map((a) => (
            <Badge key={a.id} color={a.last_checked ? "gray" : "amber"}>
              {a.name}: {a.last_checked ?? "never checked"}
            </Badge>
          ))}
        </div>
      </Section>
    </main>
  );
}

type Group = Data["needsYouNow"]["questionGroups"][number];
function QuestionGroup({ g, customerName, act }: { g: Group; customerName: (id: string) => string; act: (b: Record<string, unknown>) => Promise<void> }) {
  const [answer, setAnswer] = useState("");
  const [expires, setExpires] = useState("");
  const q = g.questions[0];
  const send = (mode: "customer_only" | "teach") =>
    act({ action: "answer_question", questionId: q.id, answer, mode, expiresAt: mode === "teach" && expires ? `${expires}T23:59:59` : null }).then(() =>
      setAnswer(""),
    );
  return (
    <div className="rounded border bg-white p-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Badge color="blue">AI didn&apos;t know</Badge>
        <b>“{g.key}”</b>
        {g.count > 1 && <Badge color="amber">asked {g.count}×</Badge>}
        <span className="text-gray-500">by {g.customers.map(customerName).join(", ")}</span>
      </div>
      <textarea className="mt-1 w-full rounded border p-1" rows={2} placeholder="Your answer…" value={answer} onChange={(e) => setAnswer(e.target.value)} />
      <div className="flex flex-wrap items-center gap-2">
        <Btn disabled={!answer.trim()} onClick={() => send("customer_only")}>
          Reply to {g.count > 1 ? "first customer" : "this customer"} only
        </Btn>
        <Btn kind="primary" disabled={!answer.trim()} onClick={() => send("teach")}>
          Reply to all {g.count} + teach the AI
        </Btn>
        <label className="text-xs text-gray-600">
          AI stops using it after (optional):{" "}
          <input type="date" className="rounded border px-1" value={expires} onChange={(e) => setExpires(e.target.value)} />
        </label>
        <Sim />
      </div>
    </div>
  );
}

type Msg = Data["outbox"][number];
function Draft({ m, customerName, act }: { m: Msg; customerName: (id: string) => string; act: (b: Record<string, unknown>) => Promise<void> }) {
  const [text, setText] = useState(m.text);
  return (
    <div className="rounded border bg-white p-2 text-sm">
      <div className="flex items-center gap-2">
        <Badge color="amber">draft</Badge> to <b>{customerName(m.customerId)}</b> · {m.reason}
      </div>
      <textarea className="mt-1 w-full rounded border p-1" rows={3} value={text} onChange={(e) => setText(e.target.value)} />
      <Btn kind="primary" onClick={() => act({ action: "send_draft", messageId: m.id, text })}>
        Send on WhatsApp
      </Btn>{" "}
      <Sim />
    </div>
  );
}
