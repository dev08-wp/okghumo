"use client";

// Owner screen: the whole Saturday on one phone screen at 8 pm.
// Every number is counted from real events in the store. Orange = needs you. Dashed = unknown.
import { useCallback, useEffect, useState } from "react";
import type { dashboard, Stage } from "@/lib/store";
import type { Settings } from "./types";
import { waLink } from "@/lib/phone";
import { Btn, CountUp, LiveDot, PageSkeleton, Pill, Rise, RiverLine, SeatDots, Section, Sim, TopBar, post, slotTime, time, useOperator } from "./ui";

type Data = Awaited<ReturnType<typeof dashboard>> & {
  storage: "redis" | "file" | "tmp";
  operator: { id: string; name: string };
  settings: Settings;
  activities: { id: string; name: string; type: "day_activity" | "multi_day_trip"; last_checked: string | null }[];
  setup: { slots: number; offers: number; policies_filled: number; policies_total: number; faq: number };
};
type Act = (b: Record<string, unknown>) => Promise<void>;

const ON_RIVER: Stage[] = ["enquiry", "qualified", "held", "confirmed", "done"];
const STAGE_LABEL: Record<Stage, string> = {
  enquiry: "Asked",
  qualified: "Ready to book",
  held: "Seats held",
  confirmed: "Confirmed",
  done: "Done",
  cancelled: "Cancelled",
  lost: "Hold expired",
};
const STAGE_TONE: Record<Stage, "muted" | "river" | "jacket" | "rapid" | "danger"> = {
  enquiry: "muted",
  qualified: "muted",
  held: "river",
  confirmed: "rapid",
  done: "rapid",
  cancelled: "danger",
  lost: "danger",
};
const today = () => new Date().toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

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

  const act: Act = async (body) => {
    setErr(null);
    try {
      await post("/api/operator/action", { operatorId: op, ...body });
      load();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  if (!data || !op)
    return (
      <>
        <TopBar op={op} ops={ops} choose={choose} here="today" />
        <PageSkeleton />
      </>
    );

  const slotOf = (slotId: string) => data.slots.find((x) => x.id === slotId);
  const activityName = (id?: string) => data.activities.find((a) => a.id === id)?.name ?? id ?? "";
  const slotName = (slotId: string) => {
    const s = slotOf(slotId);
    return s ? `${activityName(s.activity_id)}, ${slotTime(s.start)}` : slotId;
  };
  const customerName = (id: string) => data.customers.find((c) => c.id === id)?.name ?? id;
  const nyn = data.needsYouNow;
  const nynCount = nyn.followUps.length + nyn.questionGroups.length + nyn.expiringHolds.length + nyn.drafts.length;
  const c = data.counts;

  return (
    <>
      <TopBar op={op} ops={ops} choose={choose} here="today" />
      <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-8">
        <header>
          <Rise className="flex items-center gap-3">
            <p className="text-sm text-silt">{data.operator.name}</p>
            <LiveDot />
          </Rise>
          <Rise i={1}>
            <h1 className="font-display text-4xl font-bold leading-tight tracking-tight md:text-6xl">{today()}</h1>
            <RiverLine className="mt-1" />
          </Rise>
          <Rise i={2}>
            <p className="mt-2 max-w-prose text-silt">
              <b className="num text-river"><CountUp value={c.missed_calls} /></b> missed {c.missed_calls === 1 ? "call" : "calls"} followed up on WhatsApp,{" "}
              <b className="num text-river"><CountUp value={c.whatsapp} /></b> WhatsApp {c.whatsapp === 1 ? "chat" : "chats"},{" "}
              <b className="num text-river"><CountUp value={c.calls} /></b> {c.calls === 1 ? "call" : "calls"},{" "}
              <b className="num text-river"><CountUp value={c.chats} /></b> {c.chats === 1 ? "chat" : "chats"} and{" "}
              <b className="num text-river"><CountUp value={c.ai_replies} /></b> {c.ai_replies === 1 ? "AI reply" : "AI replies"} so far.
              {c.blocked_replies > 0 && (
                <span className="text-jacket"> {plural(c.blocked_replies, "reply was", "replies were")} stopped by the safety check.</span>
              )}
            </p>
          </Rise>
          {data.storage === "tmp" && (
            <p className="mt-3 rounded-md border border-dashed border-jacket bg-jacket-wash px-3 py-2 text-sm">
              This deployment isn&apos;t saving data between visits. Connect Upstash Redis in Vercel (see docs/DEPLOY.md).
            </p>
          )}
          {err && <p className="mt-3 rounded-md bg-danger/10 px-3 py-2 text-sm text-danger">{err}</p>}
          {data.activities.length === 0 && (
            <Rise i={3}>
              <a
                href={`/operator/listings?op=${op}`}
                className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-jacket/30 border-l-4 border-l-jacket bg-jacket-wash/70 px-4 py-3 hover:bg-jacket-wash"
              >
                <span>
                  <b>Add your first trip or activity.</b> Business details, offers and policies are saved, but the desk can&apos;t sell anything yet.
                </span>
                <span className="shrink-0 font-medium text-jacket">Open Listings</span>
              </a>
            </Rise>
          )}
        </header>

        <MissedCalls data={data} op={op} act={act} customerName={customerName} />

        <div className="rise grid gap-6 lg:grid-cols-[3fr_2fr]" style={{ "--d": "300ms" } as React.CSSProperties}>
          <Section title="Needs you" aside={nynCount ? plural(nynCount, "item") : undefined}>
            {nynCount === 0 ? (
              <div className="flex items-center gap-3 rounded-xl bg-rapid/10 px-4 py-4">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-rapid text-white" aria-hidden>
                  ✓
                </span>
                <p>Nothing needs you right now. The desk is handling it.</p>
              </div>
            ) : (
              <ul className="space-y-3">
                {nyn.followUps.map((f) => (
                  <NeedRow key={f.id}>
                    <div className="flex flex-wrap items-center gap-2">
                      <Pill tone={f.urgency === "urgent" ? "jacket" : "muted"}>{f.urgency === "urgent" ? "Urgent" : "Call back"}</Pill>
                      <b>{customerName(f.customerId)}</b>
                      <span className="text-sm text-silt">{time(f.createdAt)}</span>
                      {f.kind === "blocked_reply" && <Pill tone="danger">Reply stopped</Pill>}
                    </div>
                    <p className="my-1.5">{f.reason}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label="Who follows up"
                        className="rounded-md border border-river/25 bg-white px-2 py-1 text-sm"
                        value={f.owner ?? ""}
                        onChange={(e) => act({ action: "assign_followup", followUpId: f.id, owner: e.target.value || null })}
                      >
                        <option value="">Nobody assigned</option>
                        {data.settings.staff.map((s) => (
                          <option key={s.name}>{s.name}</option>
                        ))}
                      </select>
                      <Btn onClick={() => act({ action: "close_followup", followUpId: f.id })}>Mark done</Btn>
                    </div>
                  </NeedRow>
                ))}
                {nyn.questionGroups.map((g) => (
                  <QuestionGroup key={g.questions[0].id} g={g} customerName={customerName} act={act} />
                ))}
                {nyn.expiringHolds.map((h) => (
                  <NeedRow key={h.id}>
                    <div className="flex flex-wrap items-center gap-2">
                      <Pill tone="jacket">Hold ends {h.expiresAt && time(h.expiresAt)}</Pill>
                      <b>{customerName(h.customerId)}</b>
                    </div>
                    <p className="my-1.5">
                      {plural(h.seats, "seat")} on {slotName(h.slotId)}
                    </p>
                    <div className="flex items-center gap-2">
                      <Btn kind="act" onClick={() => act({ action: "confirm_hold", holdId: h.id })}>
                        Deposit paid, confirm
                      </Btn>
                      <Sim />
                    </div>
                  </NeedRow>
                ))}
                {nyn.drafts.map((m) => (
                  <Draft key={m.id} m={m} customerName={customerName} act={act} />
                ))}
              </ul>
            )}
          </Section>

          <div className="space-y-6">
            <Section title="How today went">
              <ol className="relative flex justify-between" aria-label="Customers by stage">
                <span className="absolute left-3 right-3 top-3 h-0.5 bg-river/20" aria-hidden />
                {ON_RIVER.map((s) => (
                  <li key={s} className="relative flex w-16 flex-col items-center text-center">
                    <span
                      className={`z-10 h-6 w-6 rounded-full border-2 transition-colors duration-500 ${data.funnel[s] ? "border-river bg-river shadow-[0_0_0_4px_rgb(14_59_67/0.12)]" : "border-river/30 bg-white"}`}
                    />
                    <span className="num mt-1 text-3xl font-bold">
                      <CountUp value={data.funnel[s]} />
                    </span>
                    <span className="text-xs leading-tight text-silt">{STAGE_LABEL[s]}</span>
                  </li>
                ))}
              </ol>
              <p className="mt-3 text-sm text-silt">
                Off the river: <span className="num">{data.funnel.cancelled}</span> cancelled,{" "}
                <span className="num">{data.funnel.lost}</span> hold expired without a deposit.
              </p>
            </Section>

            <Section title="Slots and seats">
              {data.slots.length === 0 ? (
                <p className="text-silt">
                  No slots yet. <a className="underline" href={`/operator/listings?op=${op}`}>Add them in Listings</a>.
                </p>
              ) : (
                <ul className="divide-y divide-mist">
                  {data.slots.map((s) => (
                    <li key={s.id} className="py-2.5">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span>
                          <span className="num font-semibold">{slotTime(s.start)}</span>{" "}
                          <span className="text-silt">{activityName(s.activity_id)}</span>
                        </span>
                        {s.status === "cancelled" ? (
                          <Pill tone="danger">Cancelled{s.cancel_reason ? `: ${s.cancel_reason}` : ""}</Pill>
                        ) : (
                          <span className="num text-sm">{s.seats_left} free</span>
                        )}
                      </div>
                      {s.status === "open" && (
                        <>
                          <div className="my-1.5">
                            <SeatDots capacity={s.capacity} left={s.seats_left} />
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <Btn
                              onClick={() => {
                                const seats = Number(prompt("How many seats were booked on Bucketlistt or another app?", "1"));
                                if (seats > 0) act({ action: "external_booking", slotId: s.id, seats });
                              }}
                            >
                              Add outside booking
                            </Btn>
                            <Sim />
                            <Btn
                              kind="danger"
                              onClick={() => {
                                const reason = prompt("Why is this slot cancelled? Customers will see this.");
                                if (reason !== null) act({ action: "cancel_slot", slotId: s.id, reason });
                              }}
                            >
                              Cancel and reschedule
                            </Btn>
                          </div>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </div>
        </div>

        <Section title="What the desk promised" aside={data.holds.length ? plural(data.holds.length, "hold") : undefined}>
          {data.holds.length === 0 ? (
            <p className="text-silt">No seats held yet.</p>
          ) : (
            <ul className="divide-y divide-mist">
              {data.holds.map((h) => (
                <li key={h.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                  <Pill tone={h.state === "confirmed" ? "rapid" : h.state === "held" ? "river" : "danger"}>
                    {{ held: "Held", confirmed: "Confirmed", released: "Released", slot_cancelled: "Slot cancelled", expired: "Expired" }[h.state]}
                  </Pill>
                  <b>{customerName(h.customerId)}</b>
                  <span>
                    {plural(h.seats, "seat")}, {slotName(h.slotId)}
                  </span>
                  {h.state === "held" && (
                    <span className="ml-auto flex items-center gap-2">
                      <span className="text-sm text-silt">until {h.expiresAt && time(h.expiresAt)}</span>
                      <Btn onClick={() => act({ action: "confirm_hold", holdId: h.id })}>Confirm</Btn>
                      <Btn onClick={() => act({ action: "release_hold", holdId: h.id })}>Release</Btn>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="Customers" aside={data.customers.length ? plural(data.customers.length, "person", "people") : undefined}>
          {data.customers.length === 0 ? (
            <p className="text-silt">Nobody has called or messaged yet.</p>
          ) : (
            <ul className="divide-y divide-mist">
              {data.customers.map((cu) => (
                <CustomerRow key={cu.id} cu={cu} data={data} activityName={activityName} />
              ))}
            </ul>
          )}
        </Section>

        {data.answered.length > 0 && (
          <Section title="Questions you answered">
            <ul className="space-y-2">
              {data.answered.map((q) => (
                <li key={q.id}>
                  <Pill tone={q.mode === "teach" ? "rapid" : "muted"}>{q.mode === "teach" ? "Desk learned this" : "One customer"}</Pill>{" "}
                  “{q.question}”: {q.answer}
                  {q.expiresAt && <span className="text-sm text-silt"> (until {q.expiresAt.slice(0, 10)})</span>}
                </li>
              ))}
            </ul>
          </Section>
        )}

        <Section
          title="What the desk knows"
          aside={
            <a className="underline" href={`/operator/listings?op=${op}`}>
              Edit in Listings
            </a>
          }
        >
          <Known data={data} op={op} />
        </Section>
      </main>
    </>
  );
}

function Row({ ok, label, children }: { ok: boolean; label: string; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3 py-2.5">
      <span
        className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] ${ok ? "bg-rapid text-white" : "border border-dashed border-silt"}`}
        aria-label={ok ? "set" : "not set"}
      >
        {ok ? "✓" : ""}
      </span>
      <span className="w-40 shrink-0 font-medium">{label}</span>
      <span className="min-w-0 flex-1 text-silt">{children}</span>
    </li>
  );
}

/** Everything saved on the Listings page, so the owner sees each change land here. */
function Known({ data, op }: { data: Data; op: string }) {
  const o = data.operator as Data["operator"] & { location?: string | null; office_hours?: string | null; owner_name?: string | null; languages?: string[] };
  const st = data.settings;
  const s = data.setup;
  const listings = `/operator/listings?op=${op}`;
  return (
    <>
      {data.activities.length === 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-3 rounded-xl border border-jacket/30 border-l-4 border-l-jacket bg-jacket-wash/60 px-4 py-3">
          <p className="flex-1">
            <b>No trips or activities yet.</b> The desk can answer about your business, offers and policies, but it can&apos;t sell anything until you
            add one.
          </p>
          <a href={listings} className="press rounded-lg bg-jacket px-3.5 py-1.5 text-sm font-medium text-white">
            Add a trip or activity
          </a>
        </div>
      )}
      <ul className="divide-y divide-mist">
        <Row ok={data.activities.length > 0} label="Trips and activities">
          {data.activities.length === 0
            ? "None yet"
            : data.activities.map((a, i) => (
                <span key={a.id}>
                  {i > 0 && ", "}
                  <span className="text-river">{a.name}</span> ({a.type === "multi_day_trip" ? "trip" : "activity"}, checked{" "}
                  {a.last_checked ? <span className="num">{a.last_checked}</span> : "never"})
                </span>
              ))}
        </Row>
        <Row ok={s.slots > 0} label="Dates and seats">
          {s.slots ? `${s.slots} ${s.slots === 1 ? "slot" : "slots"}` : "None yet: the desk won't offer any date"}
        </Row>
        <Row ok={!!(o.location && o.office_hours)} label="Business details">
          {[o.location, o.office_hours, o.owner_name && `owner ${o.owner_name}`, o.languages?.length ? o.languages.join(", ") : null]
            .filter(Boolean)
            .join(" · ") || "Not filled in"}
        </Row>
        <Row ok={s.offers > 0} label="Offers">
          {s.offers ? `${s.offers} ${s.offers === 1 ? "offer" : "offers"}` : "None: the desk gives no discounts"}
        </Row>
        <Row ok={s.policies_filled === s.policies_total} label="Policies">
          {s.policies_filled} of {s.policies_total} filled in
        </Row>
        <Row ok={st.staff.length > 0} label="Staff for handovers">
          {st.staff.length ? st.staff.map((x) => x.name).join(", ") : "Nobody yet: handovers go to the owner"}
        </Row>
        <Row ok={st.hold_expiry_min !== null} label="Seat holds">
          {st.hold_expiry_min !== null ? `Held for ${st.hold_expiry_min} min until the deposit` : "Not decided: the desk only takes details"}
        </Row>
      </ul>
    </>
  );
}

const MISSED_STAGE: Partial<Record<Stage, string>> = { held: "Seats held", confirmed: "Booked", done: "Booked", cancelled: "Cancelled", lost: "Hold expired" };

/** [SIMULATED] Missed calls, each followed by an instant WhatsApp message from the desk. */
function MissedCalls({ data, op, act, customerName }: { data: Data; op: string; act: Act; customerName: (id: string) => string }) {
  const [phone, setPhone] = useState("");
  const valid = /^\+?[0-9][0-9 -]{3,18}$/.test(phone.trim());
  return (
    <Section
      title="Missed calls"
      aside={
        <span className="flex items-center gap-2">
          Each one gets a WhatsApp message at once <Sim />
        </span>
      }
      className="rise"
    >
      <form
        className="mb-3 flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid) return;
          act({ action: "missed_call", phone: phone.trim() }).then(() => setPhone(""));
        }}
      >
        <input
          className="w-52 rounded-lg border border-river/20 bg-white px-3 py-1.5 font-display tracking-wide"
          placeholder="Made-up number, e.g. 0000000002"
          aria-label="Caller's number (made-up)"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
        <Btn kind="primary" type="submit" disabled={!valid}>
          Simulate a missed call
        </Btn>
      </form>
      <PhoneLink link={data.phoneLink} />
      {data.missedCalls.length === 0 ? (
        <p className="text-silt">No missed calls yet. When you miss one, the desk messages the caller on WhatsApp and keeps the chat going.</p>
      ) : (
        <ul className="divide-y divide-mist">
          {data.missedCalls.map((m) => (
            <MissedRow
              key={m.id}
              m={m}
              op={op}
              act={act}
              name={customerName(m.customerId)}
              ownerMsgs={data.outbox.filter((x) => x.customerId === m.customerId && x.status === "sent")}
            />
          ))}
        </ul>
      )}
    </Section>
  );
}

const ago = (iso: string | null) => {
  if (!iso) return null;
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

/** Is the owner's Android phone talking to the app? (docs/PHONE_SETUP.md) */
function PhoneLink({ link }: { link: Data["phoneLink"] }) {
  const rows: [string, string | null][] = [
    ["MacroDroid (missed calls)", link.lastMissedCallOk],
    ["AutoResponder (WhatsApp replies)", link.lastAutoresponderOk],
  ];
  const anyFail = link.recent.some((e) => !e.ok);
  return (
    <details className="mb-3 rounded-xl border border-river/10 bg-glacier/60 px-3 py-2 text-sm" open={anyFail && link.recent[0] && !link.recent[0].ok}>
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-1">
        <span className="font-medium">Your phone</span>
        {rows.map(([label, at]) => (
          <span key={label} className="flex items-center gap-1.5">
            <span className={`h-2 w-2 rounded-full ${at ? "bg-rapid" : "border border-dashed border-silt"}`} aria-hidden />
            {label}: <span className="text-silt">{at ? ago(at) : "not connected yet"}</span>
          </span>
        ))}
        {anyFail && <Pill tone="danger">Problem, open</Pill>}
      </summary>
      {link.recent.length === 0 ? (
        <p className="mt-2 text-silt">Nothing from your phone yet. Set it up with docs/PHONE_SETUP.md, then miss a call from another phone.</p>
      ) : (
        <ul className="mt-2 space-y-1">
          {link.recent.map((e, i) => (
            <li key={i} className={e.ok ? "" : "text-danger"}>
              <span className="num text-silt">{time(e.at)}</span> {e.hook === "missed-call" ? "MacroDroid" : "AutoResponder"}: {e.note}
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

function MissedRow({
  m,
  op,
  act,
  name,
  ownerMsgs,
}: {
  m: Data["missedCalls"][number];
  op: string;
  act: Act;
  name: string;
  ownerMsgs: Data["outbox"];
}) {
  const [reply, setReply] = useState("");
  const stage = MISSED_STAGE[m.stage];
  const real = m.source === "phone";
  return (
    <li className="enter py-2.5">
      <details className="group">
        <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1">
          <span className="num font-semibold">{real ? `+${m.phone}` : m.phone}</span>
          {real ? <Pill tone="jacket">Real call</Pill> : <Sim />}
          {m.botPaused && <Pill tone="muted">You&apos;re replying</Pill>}
          {name !== m.customerId && <span>{name}</span>}
          <span className="text-sm text-silt">{time(m.at)}</span>
          {stage ? (
            <Pill tone={m.stage === "cancelled" || m.stage === "lost" ? "danger" : "rapid"}>{stage}</Pill>
          ) : m.replied ? (
            <Pill tone="river">Chatting on WhatsApp</Pill>
          ) : (
            <Pill tone="muted">Messaged, no reply yet</Pill>
          )}
          {m.lastMessage && <span className="min-w-0 flex-1 truncate text-sm text-silt">“{m.lastMessage}”</span>}
          <span className="ml-auto text-sm text-silt group-open:hidden">Reply</span>
        </summary>
        {real && ownerMsgs.length > 0 && (
          <ul className="mt-2 space-y-1 text-sm">
            {ownerMsgs.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-2">
                <span className="text-silt">Your reply:</span> {x.text}
                <a className="text-rapid underline" href={waLink(m.customerId, x.text)} target="_blank" rel="noreferrer">
                  Send from your WhatsApp
                </a>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
          <Btn onClick={() => act({ action: "pause_bot", customerId: m.customerId, paused: !m.botPaused })}>
            {m.botPaused ? "Let the desk reply again" : "I'll reply myself (stop the desk)"}
          </Btn>
          {real && (
            <a className="text-rapid underline" href={waLink(m.customerId)} target="_blank" rel="noreferrer">
              Open chat in WhatsApp
            </a>
          )}
        </div>
        <form
          className="mt-2 flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const text = reply.trim();
            if (!text) return;
            // Real customers: WhatsApp opens on this device with the text typed in; you press send.
            if (real) window.open(waLink(m.customerId, text), "_blank", "noopener");
            act({ action: "send_whatsapp", customerId: m.customerId, text }).then(() => setReply(""));
          }}
        >
          <input
            className="min-w-0 flex-1 rounded-lg border border-river/20 bg-white px-3 py-1.5 text-sm"
            placeholder="Write to them yourself on WhatsApp"
            aria-label="Your WhatsApp reply"
            value={reply}
            onChange={(e) => setReply(e.target.value)}
          />
          <Btn kind="act" type="submit" disabled={!reply.trim()}>
            {real ? "Send from your WhatsApp" : "Send"}
          </Btn>
          {!real && (
            <a className="self-center text-sm text-rapid underline" href={`/?op=${op}&phone=${encodeURIComponent(m.phone)}`}>
              See their chat
            </a>
          )}
        </form>
      </details>
    </li>
  );
}

function NeedRow({ children }: { children: React.ReactNode }) {
  return <li className="enter rounded-xl border border-jacket/20 border-l-4 border-l-jacket bg-jacket-wash/60 px-3.5 py-3">{children}</li>;
}

type Customer = Data["customers"][number];
function CustomerRow({ cu, data, activityName }: { cu: Customer; data: Data; activityName: (id?: string) => string }) {
  const enq = data.enquiries.find((e) => e.customerId === cu.id);
  const msgs = data.outbox.filter((m) => m.customerId === cu.id);
  const p = cu.profile;
  return (
    <li>
      <details className="group py-2.5">
        <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2">
          <Pill tone={STAGE_TONE[cu.stage]}>{STAGE_LABEL[cu.stage]}</Pill>
          <b>{cu.name ?? cu.id}</b>
          {enq && <span className="text-sm text-silt">{enq.channel === "voice" ? "called" : "chatted"}</span>}
          <span className="text-sm">
            {p.activity_id && activityName(p.activity_id)}
            {p.date && `, ${p.date}`}
            {p.group_size ? `, group of ${p.group_size}` : ""}
          </span>
          <span className="ml-auto text-sm text-silt group-open:hidden">Show</span>
        </summary>
        <div className="mt-2 space-y-3 border-l-2 border-mist pl-3">
          {cu.history.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold">What changed</h3>
              <ul className="text-sm">
                {cu.history.map((h, i) => (
                  <li key={i}>
                    {h.field.replace("_", " ")}: {JSON.stringify(h.from)} to {JSON.stringify(h.to)}{" "}
                    <span className="text-silt">{time(h.at)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {enq && (
            <div>
              <h3 className="text-sm font-semibold">Conversation</h3>
              <ul className="space-y-1.5 text-sm">
                {enq.turns.map((t, i) => (
                  <li key={i} className={t.role === "assistant" ? "pl-4" : ""}>
                    <b>{t.role === "customer" ? "Customer" : "Desk"}:</b> {t.text}
                    {t.role === "assistant" && (
                      <div className="text-xs text-silt">
                        {t.sources?.length ? `Answered from ${t.sources.join(", ")}` : "No listing facts used"}
                      </div>
                    )}
                    {t.flagged?.length ? <div className="text-xs text-danger">Stopped: {t.flagged.join("; ")}</div> : null}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {msgs.length > 0 && (
            <div>
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                WhatsApp <Sim />
              </h3>
              <ul className="space-y-1 text-sm">
                {msgs.map((m) => (
                  <li key={m.id}>
                    <Pill tone={m.status === "sent" ? "rapid" : "jacket"}>{m.status === "sent" ? "Sent" : "Draft"}</Pill> {m.text}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </details>
    </li>
  );
}

type Group = Data["needsYouNow"]["questionGroups"][number];
function QuestionGroup({ g, customerName, act }: { g: Group; customerName: (id: string) => string; act: Act }) {
  const [answer, setAnswer] = useState("");
  const [expires, setExpires] = useState("");
  const q = g.questions[0];
  const send = (mode: "customer_only" | "teach") =>
    act({
      action: "answer_question",
      questionId: q.id,
      answer,
      mode,
      expiresAt: mode === "teach" && expires ? `${expires}T23:59:59` : null,
    }).then(() => setAnswer(""));
  return (
    <NeedRow>
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone="jacket">{g.count > 1 ? `Asked ${g.count} times` : "Desk didn't know"}</Pill>
        <span className="text-sm text-silt">from {g.customers.map(customerName).join(", ")}</span>
      </div>
      <p className="my-1.5 font-medium">“{g.key}”</p>
      <textarea
        aria-label="Your answer"
        className="w-full rounded-md border border-river/25 p-2 text-sm"
        rows={2}
        placeholder="Type your answer…"
        value={answer}
        onChange={(e) => setAnswer(e.target.value)}
      />
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        <Btn disabled={!answer.trim()} onClick={() => send("customer_only")}>
          {g.count > 1 ? "Reply to the first customer" : "Reply to this customer"}
        </Btn>
        <Btn kind="primary" disabled={!answer.trim()} onClick={() => send("teach")}>
          {g.count > 1 ? `Reply to all ${g.count} and teach the desk` : "Reply and teach the desk"}
        </Btn>
        <Sim />
      </div>
      <label className="mt-1.5 block text-xs text-silt">
        Desk stops using this answer after (optional){" "}
        <input type="date" className="rounded border border-river/25 px-1" value={expires} onChange={(e) => setExpires(e.target.value)} />
      </label>
    </NeedRow>
  );
}

type Msg = Data["outbox"][number];
function Draft({ m, customerName, act }: { m: Msg; customerName: (id: string) => string; act: Act }) {
  const [text, setText] = useState(m.text);
  return (
    <NeedRow>
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone="jacket">Draft to send</Pill>
        <b>{customerName(m.customerId)}</b>
        <span className="text-sm text-silt">{m.reason}</span>
      </div>
      <textarea
        aria-label="Message"
        className="mt-1.5 w-full rounded-md border border-river/25 p-2 text-sm"
        rows={3}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="mt-1.5 flex items-center gap-2">
        <Btn kind="act" onClick={() => act({ action: "send_draft", messageId: m.id, text })}>
          Send on WhatsApp
        </Btn>
        <Sim />
      </div>
    </NeedRow>
  );
}
