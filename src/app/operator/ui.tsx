"use client";

// Shared UI for the "evening river log" look. Tokens live in globals.css.
import { useEffect, useState } from "react";

export function Section({
  title,
  aside,
  children,
  className = "",
}: {
  title: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={className}>
      <div className="mb-2 flex items-baseline justify-between gap-3 border-b border-mist pb-1">
        <h2 className="font-display text-lg font-semibold">{title}</h2>
        {aside && <div className="text-sm text-silt">{aside}</div>}
      </div>
      {children}
    </section>
  );
}

const PILL: Record<string, string> = {
  river: "bg-river text-white",
  rapid: "bg-rapid/15 text-rapid",
  jacket: "bg-jacket text-white",
  muted: "bg-mist text-river",
  danger: "bg-danger/10 text-danger",
  unknown: "border border-dashed border-silt text-silt",
};
export function Pill({ children, tone = "muted" }: { children: React.ReactNode; tone?: keyof typeof PILL }) {
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${PILL[tone]}`}>{children}</span>;
}

/** Marks anything faked for the demo (calls, WhatsApp, other booking apps). */
export const Sim = () => (
  <span title="Simulated for the demo: no real phone, WhatsApp or booking app is connected" className="rounded border border-dashed border-silt px-1 text-[11px] text-silt">
    simulated
  </span>
);

/** Undecided / unknown value: dashed, never a made-up default. */
export const Unknown = ({ label = "not decided" }: { label?: string }) => (
  <span className="rounded border border-dashed border-silt px-1.5 text-sm text-silt">{label}</span>
);

export function Btn(props: React.ButtonHTMLAttributes<HTMLButtonElement> & { kind?: "primary" | "plain" | "act" | "danger" }) {
  const { kind = "plain", className = "", ...rest } = props;
  const k = {
    primary: "bg-river text-white hover:bg-river-soft",
    act: "bg-jacket text-white hover:brightness-95",
    plain: "border border-river/25 bg-white text-river hover:border-river",
    danger: "border border-danger/40 bg-white text-danger hover:border-danger",
  }[kind];
  return <button {...rest} className={`rounded-md px-3 py-1.5 text-sm font-medium disabled:opacity-40 ${k} ${className}`} />;
}

/** Seats as dots, like seats in a raft: filled = taken, ring = free. */
export function SeatDots({ capacity, left }: { capacity: number; left: number }) {
  const taken = capacity - left;
  if (capacity > 24)
    return (
      <span className="num text-sm">
        {left}/{capacity} free
      </span>
    );
  return (
    <span className="inline-flex flex-wrap gap-1" aria-label={`${left} of ${capacity} seats free`}>
      {Array.from({ length: capacity }, (_, i) => (
        <span key={i} className={`h-2.5 w-2.5 rounded-full ${i < taken ? "bg-river" : "border border-river/40"}`} />
      ))}
    </span>
  );
}

/** Operator picker (reads ?op= from the URL, defaults to the first operator). */
export function useOperator(): [string | null, { id: string; name: string }[], (id: string) => void] {
  const [ops, setOps] = useState<{ id: string; name: string }[]>([]);
  const [op, setOp] = useState<string | null>(null);
  useEffect(() => {
    fetch("/api/listing")
      .then((r) => r.json())
      .then((d) => {
        setOps(d.operators ?? []);
        const fromUrl = new URLSearchParams(window.location.search).get("op");
        setOp(fromUrl ?? d.operators?.[0]?.id ?? null);
      });
  }, []);
  const choose = (id: string) => {
    setOp(id);
    const u = new URL(window.location.href);
    u.searchParams.set("op", id);
    window.history.replaceState(null, "", u);
  };
  return [op, ops, choose];
}

export function TopBar({
  op,
  ops,
  choose,
  here,
}: {
  op: string | null;
  ops: { id: string; name: string }[];
  choose: (id: string) => void;
  here: "today" | "listings" | "customer";
}) {
  const link = (key: typeof here, href: string, label: string) => (
    <a
      href={`${href}?op=${op ?? ""}`}
      aria-current={here === key ? "page" : undefined}
      className={`rounded-md px-2.5 py-1 ${here === key ? "bg-white/15 font-semibold" : "text-white/80 hover:text-white"}`}
    >
      {label}
    </a>
  );
  return (
    <header className="bg-river text-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
        <span className="font-display text-base font-semibold">OkGhumo AI Desk</span>
        <nav className="flex gap-1 text-sm">
          {link("today", "/operator", "Today")}
          {link("listings", "/operator/listings", "Listings")}
          {link("customer", "/", "Customer view")}
        </nav>
        <select
          aria-label="Operator"
          className="ml-auto max-w-[16rem] rounded-md border border-white/30 bg-river px-2 py-1 text-sm"
          value={op ?? ""}
          onChange={(e) => choose(e.target.value)}
        >
          {ops.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </div>
    </header>
  );
}

export async function post(url: string, body: unknown, method = "POST") {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json();
  if (!r.ok) throw Object.assign(new Error(typeof d.error === "string" ? d.error : "Request failed"), { data: d });
  return d;
}

export const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
export const slotTime = (start: string) => {
  const d = new Date(start);
  return Number.isNaN(d.getTime())
    ? start
    : d.toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
};
