"use client";

// Small shared UI bits for the operator screens. TODO(member 5 + friend): real design pass.
import { useEffect, useState } from "react";

export function Section({ title, children, tone }: { title: string; children: React.ReactNode; tone?: "alert" }) {
  return (
    <section className={`rounded-xl border p-3 ${tone === "alert" ? "border-red-300 bg-red-50" : "bg-white"}`}>
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-gray-600">{title}</h2>
      {children}
    </section>
  );
}

export function Badge({ children, color = "gray" }: { children: React.ReactNode; color?: string }) {
  const colors: Record<string, string> = {
    gray: "bg-gray-100 text-gray-700",
    green: "bg-green-100 text-green-800",
    amber: "bg-amber-100 text-amber-800",
    red: "bg-red-100 text-red-800",
    blue: "bg-blue-100 text-blue-800",
  };
  return <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${colors[color]}`}>{children}</span>;
}

export const Sim = () => <Badge color="amber">SIMULATED</Badge>;

export function Btn(props: React.ButtonHTMLAttributes<HTMLButtonElement> & { kind?: "primary" | "plain" | "danger" }) {
  const { kind = "plain", className = "", ...rest } = props;
  const k = {
    primary: "bg-black text-white",
    plain: "border bg-white",
    danger: "border border-red-300 bg-white text-red-700",
  }[kind];
  return <button {...rest} className={`rounded px-2 py-1 text-sm disabled:opacity-50 ${k} ${className}`} />;
}

/** Operator picker (reads ?op= from the URL, defaults to the first operator). */
export function useOperator(): [string | null, { id: string; name: string }[], (id: string) => void] {
  const [ops, setOps] = useState<{ id: string; name: string }[]>([]);
  const [op, setOp] = useState<string | null>(null);
  useEffect(() => {
    fetch("/api/listing")
      .then((r) => r.json())
      .then((d) => {
        setOps(d.operators);
        const fromUrl = new URLSearchParams(window.location.search).get("op");
        setOp(fromUrl ?? d.operators[0]?.id ?? null);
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

export function OperatorNav({ op, ops, choose, here }: { op: string | null; ops: { id: string; name: string }[]; choose: (id: string) => void; here: "dashboard" | "listings" }) {
  return (
    <nav className="flex flex-wrap items-center gap-3 text-sm">
      <select className="rounded border px-2 py-1" value={op ?? ""} onChange={(e) => choose(e.target.value)}>
        {ops.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
      <a className={here === "dashboard" ? "font-semibold" : "underline"} href={`/operator?op=${op ?? ""}`}>
        Today
      </a>
      <a className={here === "listings" ? "font-semibold" : "underline"} href={`/operator/listings?op=${op ?? ""}`}>
        Listings & settings
      </a>
      <a className="underline" href={`/?op=${op ?? ""}`}>
        Customer view →
      </a>
    </nav>
  );
}

export async function post(url: string, body: unknown, method = "POST") {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json();
  if (!r.ok) throw Object.assign(new Error(d.error ?? "failed"), { data: d });
  return d;
}
