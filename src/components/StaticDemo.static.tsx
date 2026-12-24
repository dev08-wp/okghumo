"use client";

// Static demo only (GitHub Pages, NEXT_PUBLIC_STATIC_DEMO=1): there is no server, so this answers the
// app's own /api/* calls inside the browser by running the SAME route handlers, with data saved in
// localStorage. Installed when this module loads, before any page asks for data.
import { useState } from "react";
import { GET as dashboard } from "@/app/api/dashboard/route";
import { POST as action } from "@/app/api/operator/action/route";
import { POST as chat } from "@/app/api/chat/route";
import { GET as whatsapp } from "@/app/api/whatsapp/route";
import { GET as listingGet, PUT as listingPut } from "@/app/api/listing/route";
import { STATIC_DEMO } from "@/lib/static/demo";

type Handler = (r: Request) => Promise<Response>;
const ROUTES: Record<string, Partial<Record<string, Handler>>> = {
  "/api/dashboard": { GET: dashboard },
  "/api/operator/action": { POST: action },
  "/api/chat": { POST: chat },
  "/api/whatsapp": { GET: whatsapp },
  "/api/listing": { GET: listingGet, PUT: listingPut },
  // Voice: the browser's own speech; no keys in a public page.
  "/api/voice": { GET: async () => Response.json({ engine: "browser" }) },
};

if (STATIC_DEMO && typeof window !== "undefined" && !(window as { __deskApi?: boolean }).__deskApi) {
  (window as { __deskApi?: boolean }).__deskApi = true;
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, window.location.origin);
    if (url.origin !== window.location.origin || !url.pathname.startsWith("/api/")) return realFetch(input, init);
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    const handler = ROUTES[url.pathname]?.[method];
    if (!handler) return Response.json({ error: "Not available in the demo website (needs the full app)." }, { status: 501 });
    try {
      return await handler(new Request(url, init));
    } catch (e) {
      console.error(e);
      return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
    }
  };
}

/** A thin bar so nobody mistakes the demo for the live product. */
export function StaticDemoBar() {
  const [open, setOpen] = useState(true);
  if (!STATIC_DEMO || !open) return null;
  const reset = () => {
    if (!confirm("Clear all demo calls, chats, tickets and listing edits saved in this browser?")) return;
    for (const k of Object.keys(window.localStorage)) if (k.startsWith("rush:")) window.localStorage.removeItem(k);
    window.location.reload();
  };
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-river px-3 py-1.5 text-center text-xs text-white">
      <span>
        <b>Demo website.</b> Runs in your browser: data stays on this device, no real calls or WhatsApp, and no AI (questions the FAQ
        can&apos;t answer go to the owner).
      </span>
      <button className="underline" onClick={reset}>
        Reset demo
      </button>
      <button aria-label="Hide" className="opacity-70" onClick={() => setOpen(false)}>
        ✕
      </button>
    </div>
  );
}
