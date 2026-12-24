"use client";

// Shared UI for the "evening river log" look. Tokens live in globals.css.
import { useEffect, useRef, useState } from "react";
import { withBase } from "@/lib/static/demo";

export function Section({
  title,
  aside,
  children,
  className = "",
  id,
}: {
  title: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section id={id} className={`surface p-4 md:p-5 ${className}`}>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="font-display text-xl font-semibold tracking-tight">{title}</h2>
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
    primary: "bg-river text-white shadow-sm shadow-river/30 hover:bg-river-soft",
    act: "bg-jacket text-white shadow-sm shadow-jacket/40 hover:brightness-95",
    plain: "border border-river/25 bg-white text-river hover:border-river",
    danger: "border border-danger/40 bg-white text-danger hover:border-danger",
  }[kind];
  return <button {...rest} className={`press rounded-lg px-3.5 py-1.5 text-sm font-medium disabled:opacity-40 ${k} ${className}`} />;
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
      href={withBase(`${href}?op=${op ?? ""}`)}
      aria-current={here === key ? "page" : undefined}
      className={`rounded-md px-2.5 py-1 ${here === key ? "bg-white/15 font-semibold" : "text-white/80 hover:text-white"}`}
    >
      {label}
    </a>
  );
  return (
    <header className="sticky top-0 z-20 border-b border-white/10 bg-river/95 text-white backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
        <a href={withBase(`/operator?op=${op ?? ""}`)} className="flex items-center gap-2">
          <Mark />
          <span className="font-display text-base font-semibold tracking-tight">OkGhumo AI Desk</span>
        </a>
        <nav className="flex gap-1 text-sm">
          {link("today", "/operator", "Today")}
          {link("listings", "/operator/listings", "Listings")}
          {link("customer", "/", "Customer view")}
        </nav>
        <select
          aria-label="Operator"
          className="ml-auto max-w-[16rem] rounded-lg border border-white/20 bg-white/10 px-2 py-1 text-sm"
          value={op ?? ""}
          onChange={(e) => choose(e.target.value)}
        >
          {ops.map((o) => (
            <option key={o.id} value={o.id} className="text-river">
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

/** Brand mark: a raft on a river line. */
export const Mark = () => (
  <svg viewBox="0 0 28 28" className="h-7 w-7" aria-hidden>
    <rect width="28" height="28" rx="8" fill="#F26A1B" />
    <path d="M5 17c3-3 6 3 9 0s6 3 9 0" fill="none" stroke="white" strokeWidth="2.2" strokeLinecap="round" />
    <path d="M9 12.5h10l-1.5 2.5h-7z" fill="white" />
  </svg>
);

/** Number that glides to its new value (instant if the user prefers reduced motion). */
export function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    from.current = value;
    if (start === value || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const id = requestAnimationFrame(() => setShown(value));
      return () => cancelAnimationFrame(id);
    }
    const t0 = performance.now();
    let id = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / 700);
      setShown(Math.round(start + (value - start) * (1 - (1 - k) ** 3)));
      if (k < 1) id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [value]);
  return <>{shown}</>;
}

/** Hand-drawn river line under page titles; draws itself once on load. */
export const RiverLine = ({ className = "" }: { className?: string }) => (
  <svg viewBox="0 0 320 14" preserveAspectRatio="none" className={`h-3 w-full max-w-xs ${className}`} aria-hidden>
    <path
      className="draw"
      pathLength={1}
      d="M2 8 C 30 2, 52 13, 80 7 S 130 2, 160 8 S 214 13, 240 7 S 292 2, 318 7"
      fill="none"
      stroke="#2F8F83"
      strokeWidth="2.5"
      strokeLinecap="round"
    />
  </svg>
);

/** Staggered rise-in wrapper for page headers. */
export const Rise = ({ i = 0, children, className = "" }: { i?: number; children: React.ReactNode; className?: string }) => (
  <div className={`rise ${className}`} style={{ "--d": `${i * 90}ms` } as React.CSSProperties}>
    {children}
  </div>
);

export const Skeleton = ({ className = "" }: { className?: string }) => <div className={`skeleton ${className}`} aria-hidden />;

/** Loading screen shaped like the page, instead of a bare "Loading…". */
export const PageSkeleton = () => (
  <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6" aria-busy="true" aria-label="Loading">
    <Skeleton className="h-4 w-40" />
    <Skeleton className="h-12 w-80 max-w-full" />
    <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
      <Skeleton className="h-56" />
      <Skeleton className="h-56" />
    </div>
  </main>
);

export function LiveDot() {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-silt" title="This screen refreshes itself every few seconds">
      <span className="live-dot h-2 w-2 rounded-full bg-rapid" /> Live
    </span>
  );
}
