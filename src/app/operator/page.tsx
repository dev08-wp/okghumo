"use client";

// Operator screen v0: "the whole Saturday on one screen at 8 pm".
// TODO(friend + member 5): real design, filters, assign follow-up owner, approve answers → FAQ,
// cancel slot → reschedule everyone, confirm/release holds.
import { useEffect, useState } from "react";
import type { dashboard } from "@/lib/store";

type Data = ReturnType<typeof dashboard> & { operator: { name: string } };

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded border p-3">
      <h2 className="mb-2 font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export default function Operator() {
  const [data, setData] = useState<Data | null>(null);

  useEffect(() => {
    const load = () =>
      fetch("/api/dashboard?operatorId=concept-operator")
        .then((r) => r.json())
        .then(setData);
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, []);

  if (!data) return <p className="p-6">Loading…</p>;

  return (
    <main className="mx-auto grid max-w-6xl gap-4 p-6 md:grid-cols-2">
      <h1 className="text-xl font-bold md:col-span-2">{data.operator.name}: today</h1>
      <Section title={`Enquiries (${data.enquiries.length})`}>
        {data.enquiries.map((e) => (
          <div key={e.id} className="border-b py-1 text-sm">
            <b>{e.customerId}</b> · {e.status} · {e.turns.length} msgs · last: “
            {e.turns.at(-1)?.text.slice(0, 80)}”
          </div>
        ))}
      </Section>
      <Section title={`Promised: seat holds (${data.holds.length})`}>
        {data.holds.map((h) => (
          <div key={h.id} className="text-sm">
            {h.customerId} · {h.seats} seats · {h.slotId} · {h.status}
          </div>
        ))}
      </Section>
      <Section title={`Open questions (${data.openQuestions.filter((q) => !q.approved).length})`}>
        {data.openQuestions.map((q) => (
          <div key={q.id} className="text-sm">
            {q.customerId}: {q.question} {q.approved ? "✅" : "⏳"}
          </div>
        ))}
      </Section>
      <Section title={`Follow-ups (${data.followUps.filter((f) => f.status === "open").length})`}>
        {data.followUps.map((f) => (
          <div key={f.id} className="text-sm">
            [{f.urgency}] {f.customerId}: {f.reason} · owner: {f.owner ?? "unassigned"}
          </div>
        ))}
      </Section>
      <Section title="Customer memory">
        {data.customers.map((c) => (
          <details key={c.id} className="text-sm">
            <summary>
              {c.name ?? c.id} · {JSON.stringify(c.profile)}
            </summary>
            <ul className="ml-4 list-disc">
              {c.history.map((h, i) => (
                <li key={i}>
                  {h.field}: {JSON.stringify(h.from)} → {JSON.stringify(h.to)}
                </li>
              ))}
            </ul>
          </details>
        ))}
      </Section>
    </main>
  );
}
