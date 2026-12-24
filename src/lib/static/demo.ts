/**
 * Static demo (GitHub Pages): the whole app runs in the visitor's browser.
 * Built with `npm run build:pages`, which sets NEXT_PUBLIC_STATIC_DEMO=1.
 * - Data is saved in the browser (localStorage), not on a server.
 * - No AI: questions the FAQ and menu can't answer go to the owner's "Needs you" list.
 * - No real phone: missed calls and WhatsApp are simulated, as in the normal app.
 */
export const STATIC_DEMO = process.env.NEXT_PUBLIC_STATIC_DEMO === "1";
const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** An in-app link that also works under GitHub Pages' /<repo>/ path ("/operator?op=x" → "/okghumo/operator/?op=x"). */
export function withBase(href: string) {
  if (!STATIC_DEMO) return href;
  const [path, query] = href.split("?");
  const p = path === "/" || path.endsWith("/") ? path : `${path}/`;
  return `${BASE}${p}${query !== undefined ? `?${query}` : ""}`;
}
