// Pretends to be your Android phone (MacroDroid + AutoResponder) and checks every step of the
// missed call → WhatsApp flow against a running app, local or deployed.
//
//   BASE_URL=https://<app>.vercel.app HOOK_SECRET=… SITE_PASSWORD=… npm run phone-check
//
// Uses made-up numbers (+91 12300 xxxxx, Indian mobiles never start with 1). They show up on the
// Today screen as real calls named "phone-check", so you can see the result there too.
const BASE = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const SECRET = process.env.HOOK_SECRET ?? "";
const OP = process.env.OPERATOR ?? process.env.DEFAULT_OPERATOR_ID ?? "concept-operator";
const site: Record<string, string> = process.env.SITE_PASSWORD ? { Authorization: `Basic ${btoa(`check:${process.env.SITE_PASSWORD}`)}` } : {};

type Result = "PASS" | "FAIL" | "WARN";
const results: { r: Result; name: string; detail: string }[] = [];
const report = (r: Result, name: string, detail = "") => {
  results.push({ r, name, detail });
  console.log(`${r}  ${name}${detail ? `\n      ${detail}` : ""}`);
};

const suffix = String(Date.now()).slice(-5);
const callerPretty = `+91 12300 ${suffix}`; // how a WhatsApp notification shows an unsaved number
const callerLog = `12300${suffix}`; // how the call log gives it to MacroDroid

async function missedCall(phone: string, secret = SECRET) {
  const r = await fetch(`${BASE}/api/hooks/missed-call?op=${OP}&reply=link`, {
    method: "POST",
    headers: { "x-hook-secret": secret, "Content-Type": "application/json" },
    body: JSON.stringify({ phone }),
  });
  return { status: r.status, body: await r.text() };
}

async function autoresponder(sender: string, message: string, extra: Record<string, unknown> = {}) {
  const t0 = Date.now();
  const r = await fetch(`${BASE}/api/hooks/autoresponder?op=${OP}`, {
    method: "POST",
    headers: { "X-Hook-Secret": SECRET, "Content-Type": "application/json" },
    // Exactly the shape AutoResponder's "web server" feature sends.
    body: JSON.stringify({
      appPackageName: "tkstudio.autoresponderforwa",
      messengerPackageName: "com.whatsapp",
      query: { sender, message, isGroup: false, groupParticipant: "", ruleId: 1, isTestMessage: false, ...extra },
    }),
  });
  const d = (await r.json().catch(() => ({}))) as { replies?: { message: string }[] };
  return { status: r.status, replies: (d.replies ?? []).map((x) => x.message), ms: Date.now() - t0 };
}

async function main() {
  if (!SECRET) {
    console.error("Set HOOK_SECRET (the same value as on the server).");
    process.exit(1);
  }
  console.log(`Checking ${BASE} (operator ${OP}) as your phone, caller ${callerPretty}\n`);

  // MacroDroid side
  const wrong = await missedCall(callerLog, "not-the-secret");
  report(wrong.status === 401 ? "PASS" : "FAIL", "Wrong secret is refused", `status ${wrong.status}`);

  const first = await missedCall(callerLog);
  const expected = `https://wa.me/9112300${suffix}?text=`;
  report(
    first.status === 200 && first.body.startsWith(expected) ? "PASS" : "FAIL",
    "Missed call → WhatsApp link with the first message",
    first.status === 200 ? decodeURIComponent(first.body.split("?text=")[1] ?? first.body) : `status ${first.status}: ${first.body.slice(0, 200)}`,
  );

  const again = await missedCall(callerLog);
  report(again.status === 200 && again.body === "" ? "PASS" : "FAIL", "Second missed call within 30 min → no second message", `body "${again.body.slice(0, 60)}"`);

  // AutoResponder side
  const test = await autoresponder("AutoResponder", "test", { isTestMessage: true });
  report(test.replies[0]?.includes("connected") ? "PASS" : "FAIL", "AutoResponder test message", test.replies[0] ?? `status ${test.status}`);

  const friend = await autoresponder("Ravi Bhaiya", "hi, dinner tonight?");
  report(friend.replies.length === 0 ? "PASS" : "FAIL", "Saved contact gets no reply", JSON.stringify(friend.replies));

  const stranger = await autoresponder(`+91 12300 ${String((Number(suffix) + 1) % 100000).padStart(5, "0")}`, "hello");
  report(stranger.replies.length === 0 ? "PASS" : "FAIL", "Number that never called gets no reply", JSON.stringify(stranger.replies));

  const group = await autoresponder(callerPretty, "hello group", { isGroup: true });
  report(group.replies.length === 0 ? "PASS" : "FAIL", "Group messages get no reply", JSON.stringify(group.replies));

  // FAQ answered word for word (needs the site password if the site has one)
  const listing = await fetch(`${BASE}/api/listing?operatorId=${OP}`, { headers: site });
  const faq = listing.ok ? ((await listing.json()) as { kb: { faq: { q: string; a: string; expires_at?: string | null }[] } }).kb.faq : null;
  const today = new Date().toISOString().slice(0, 10);
  const live = faq?.find((f) => !f.expires_at || f.expires_at >= today);
  if (!faq) report("WARN", "FAQ answer", `couldn't read the listing (status ${listing.status}); set SITE_PASSWORD`);
  else if (!live) report("WARN", "FAQ answer", "no FAQ in the listing yet: add one in Listings → FAQ to test this");
  else {
    const r = await autoresponder(callerPretty, live.q);
    report(r.replies[0] === live.a ? "PASS" : "FAIL", "Caller's FAQ question → owner's answer word for word", `asked "${live.q}" → "${r.replies[0] ?? "(no reply)"}"`);
  }

  // AI path (a question the FAQ won't match)
  const ai = await autoresponder(callerPretty, "Hi, what can I book with you for this weekend for my family?");
  const holding = "Thanks for your message! We'll get back to you shortly.";
  if (ai.replies.length === 0) report("FAIL", "Caller's other question → AI answer", `no reply (status ${ai.status})`);
  else if (ai.replies[0] === holding)
    report("WARN", "Caller's other question → AI answer", "got the holding reply: the AI isn't working (LLM key missing or out of free quota). See Needs you on Today.");
  else report("PASS", "Caller's other question → AI answer", `${ai.ms} ms: "${ai.replies[0].slice(0, 160)}"`);
  if (ai.ms > 15000) report("WARN", "AI reply speed", `${ai.ms} ms; AutoResponder may give up on very slow replies`);

  const n = (r: Result) => results.filter((x) => x.r === r).length;
  console.log(`\n${n("PASS")} pass, ${n("FAIL")} fail, ${n("WARN")} warning`);
  if (n("FAIL")) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
