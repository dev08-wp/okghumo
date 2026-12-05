/**
 * Runtime store: customers (memory), enquiries, holds, questions inbox, follow-ups,
 * WhatsApp outbox [SIMULATED], slot changes (cancellations, outside bookings [SIMULATED]).
 *
 * v0 = a JSON file (data/runtime/store.json, gitignored; override with STORE_FILE). Local dev only.
 * TODO(friend): swap the internals for Supabase Postgres before deploying to Vercel.
 * Keep exported signatures the same so the AI code doesn't change.
 */
import { randomUUID } from "node:crypto";
import type { OperatorKB, Slot } from "../kb/types";
import { getJSON, setJSON } from "../storage.ts";

// ---------- types ----------
export interface CustomerProfile {
  activity_id?: string | null;
  date?: string | null;
  group_size?: number | null;
  members?: { age: number | null; weight_kg: number | null }[];
  language?: string | null;
  notes?: string | null;
}
export interface Customer {
  id: string;
  operatorId: string;
  name: string | null;
  profile: CustomerProfile;
  history: { field: string; from: unknown; to: unknown; at: string }[];
  createdAt: string;
}
export type Channel = "chat" | "voice" | "whatsapp";
export interface EnquiryTurn {
  at: string;
  /** Which channel this turn happened on (older turns: see Enquiry.channel). */
  channel?: Channel;
  role: "customer" | "assistant";
  text: string;
  tools?: { name: string; input: unknown; output: unknown }[];
  /** Where each fact came from, e.g. "Rafting › rules". */
  sources?: string[];
  flagged?: string[];
}
export interface Enquiry {
  id: string;
  operatorId: string;
  customerId: string;
  channel: Channel;
  turns: EnquiryTurn[];
  createdAt: string;
}
export type HoldStatus = "held" | "confirmed" | "released" | "slot_cancelled";
export interface Hold {
  id: string;
  operatorId: string;
  slotId: string;
  customerId: string;
  seats: number;
  status: HoldStatus;
  /** null = no expiry (only after confirmation). */
  expiresAt: string | null;
  createdAt: string;
}
export interface OpenQuestion {
  id: string;
  operatorId: string;
  customerId: string;
  question: string;
  answer: string | null;
  mode: "customer_only" | "teach" | null;
  /** For taught answers: when the AI stops using it. */
  expiresAt: string | null;
  answeredAt: string | null;
  createdAt: string;
}
export interface FollowUp {
  id: string;
  operatorId: string;
  customerId: string;
  kind: "handover" | "callback" | "blocked_reply";
  reason: string;
  urgency: "low" | "normal" | "urgent";
  owner: string | null;
  status: "open" | "done";
  createdAt: string;
}
/** [SIMULATED] WhatsApp messages. No real numbers, nothing leaves the app. */
export interface OutboxMessage {
  id: string;
  operatorId: string;
  customerId: string;
  text: string;
  reason: string;
  status: "draft" | "sent";
  createdAt: string;
}
export interface SlotChange {
  operatorId: string;
  slotId: string;
  cancelled: boolean;
  cancelReason: string | null;
  /** Seats booked from other channels after the KB was written [SIMULATED in demo]. */
  externalSeats: number;
}

/** [SIMULATED] A call the owner missed; the desk messages the caller on WhatsApp straight away. */
export interface MissedCall {
  id: string;
  operatorId: string;
  customerId: string;
  phone: string;
  at: string;
  /** "phone" = reported by the owner's Android phone (real); "simulated" = demo button. */
  source?: "phone" | "simulated";
  /** Owner took over this chat: the desk stops auto-replying. */
  botPaused?: boolean;
}

/** Every time the owner's phone apps contact the server, so setup problems are visible on Today. */
export interface HookEvent {
  at: string;
  /** null when the request was refused before we knew the operator (e.g. wrong secret). */
  operatorId: string | null;
  hook: "missed-call" | "autoresponder";
  ok: boolean;
  note: string;
}

interface DB {
  hookEvents: HookEvent[];
  missedCalls: MissedCall[];
  customers: Customer[];
  enquiries: Enquiry[];
  holds: Hold[];
  openQuestions: OpenQuestion[];
  followUps: FollowUp[];
  outbox: OutboxMessage[];
  slotChanges: SlotChange[];
}

// ---------- storage (src/lib/storage.ts: Upstash Redis on Vercel, JSON file locally) ----------
const empty = (): DB => ({
  hookEvents: [],
  missedCalls: [],
  customers: [],
  enquiries: [],
  holds: [],
  openQuestions: [],
  followUps: [],
  outbox: [],
  slotChanges: [],
});
async function read(): Promise<DB> {
  return { ...empty(), ...((await getJSON<DB>("store")) ?? {}) };
}
async function write(db: DB) {
  await setJSON("store", db);
}
const iso = (d = new Date()) => d.toISOString();
const mine = <T extends { operatorId: string }>(xs: T[], operatorId: string) =>
  xs.filter((x) => x.operatorId === operatorId);

// ---------- customers / memory ----------
export async function findCustomer(operatorId: string, customerId: string): Promise<Customer | null> {
  return (await read()).customers.find((x) => x.id === customerId && x.operatorId === operatorId) ?? null;
}

export async function getOrCreateCustomer(operatorId: string, customerId: string): Promise<Customer> {
  const db = await read();
  let c = db.customers.find((x) => x.id === customerId && x.operatorId === operatorId);
  if (!c) {
    c = { id: customerId, operatorId, name: null, profile: {}, history: [], createdAt: iso() };
    db.customers.push(c);
    await write(db);
  }
  return c;
}

/** Updates memory and records every change (e.g. group 6 → 9) in history. */
export async function updateCustomer(
  operatorId: string,
  customerId: string,
  patch: { name?: string | null } & CustomerProfile,
): Promise<Customer> {
  const db = await read();
  const c = db.customers.find((x) => x.id === customerId && x.operatorId === operatorId);
  if (!c) throw new Error("customer not found");
  const { name, ...profile } = patch;
  if (name !== undefined && name !== c.name) {
    c.history.push({ field: "name", from: c.name, to: name, at: iso() });
    c.name = name;
  }
  for (const [k, v] of Object.entries(profile) as [keyof CustomerProfile, unknown][]) {
    if (v === undefined) continue;
    const before = c.profile[k];
    if (JSON.stringify(before) !== JSON.stringify(v)) {
      c.history.push({ field: k, from: before ?? null, to: v, at: iso() });
      (c.profile as Record<string, unknown>)[k] = v;
    }
  }
  await write(db);
  return c;
}

// ---------- slots / seats / holds ----------
function slotChange(db: DB, operatorId: string, slotId: string): SlotChange {
  let s = db.slotChanges.find((x) => x.operatorId === operatorId && x.slotId === slotId);
  if (!s) {
    s = { operatorId, slotId, cancelled: false, cancelReason: null, externalSeats: 0 };
    db.slotChanges.push(s);
  }
  return s;
}

/** A hold counts against seats while held (not expired) or confirmed. */
export function holdState(h: Hold, now = new Date()): HoldStatus | "expired" {
  if (h.status === "held" && h.expiresAt && new Date(h.expiresAt) <= now) return "expired";
  return h.status;
}
const isActive = (h: Hold, now?: Date) => ["held", "confirmed"].includes(holdState(h, now));

function computeSlot(db: DB, operatorId: string, slot: Slot, excludeHoldId?: string) {
  const ch = db.slotChanges.find((x) => x.operatorId === operatorId && x.slotId === slot.id);
  const cancelled = slot.status === "cancelled" || !!ch?.cancelled;
  const held = db.holds
    .filter((h) => h.operatorId === operatorId && h.slotId === slot.id && h.id !== excludeHoldId && isActive(h))
    .reduce((n, h) => n + h.seats, 0);
  const seats_left = cancelled ? 0 : Math.max(0, slot.capacity - slot.booked - (ch?.externalSeats ?? 0) - held);
  return { status: cancelled ? ("cancelled" as const) : ("open" as const), seats_left, cancel_reason: ch?.cancelReason ?? null };
}

/** Live status + seats left: the ONE seat count the AI and the owner both see. */
export async function slotLive(operatorId: string, slot: Slot) {
  return computeSlot(await read(), operatorId, slot);
}

/**
 * Hold seats. Replaces this customer's active hold on the same slot, so a group going 6 → 9 is
 * one hold, not two. Holds expire after `expiryMin` unless the owner confirms (10% paid).
 */
export async function createHold(
  operatorId: string,
  slot: Slot,
  customerId: string,
  seats: number,
  expiryMin: number,
): Promise<{ ok: true; hold: Hold } | { ok: false; reason: string; seats_left: number }> {
  if (!Number.isInteger(seats) || seats < 1) return { ok: false, reason: "seats must be 1 or more", seats_left: 0 };
  const db = await read();
  const mineHold = db.holds.find(
    (h) => h.operatorId === operatorId && h.slotId === slot.id && h.customerId === customerId && holdState(h) === "held",
  );
  const live = computeSlot(db, operatorId, slot, mineHold?.id);
  if (live.status === "cancelled") return { ok: false, reason: "slot is cancelled", seats_left: 0 };
  if (seats > live.seats_left) return { ok: false, reason: "not enough seats", seats_left: live.seats_left };
  const expiresAt = iso(new Date(Date.now() + expiryMin * 60_000));
  if (mineHold) {
    mineHold.seats = seats;
    mineHold.expiresAt = expiresAt;
    await write(db);
    return { ok: true, hold: mineHold };
  }
  const hold: Hold = {
    id: randomUUID(),
    operatorId,
    slotId: slot.id,
    customerId,
    seats,
    status: "held",
    expiresAt,
    createdAt: iso(),
  };
  db.holds.push(hold);
  await write(db);
  return { ok: true, hold };
}

/** Customer cancels their own held seats (via the AI). Confirmed bookings need a human. */
export async function releaseCustomerHold(operatorId: string, customerId: string, slotId: string) {
  const db = await read();
  const h = db.holds.find(
    (x) => x.operatorId === operatorId && x.customerId === customerId && x.slotId === slotId && holdState(x) === "held",
  );
  if (!h) return { ok: false as const, reason: "no active unconfirmed hold on that slot" };
  h.status = "released";
  await write(db);
  return { ok: true as const, seats: h.seats };
}

/** Owner actions on a hold. confirm = 10% paid in OkGhumo [SIMULATED]. */
export async function setHoldStatus(operatorId: string, holdId: string, status: "confirmed" | "released") {
  const db = await read();
  const h = db.holds.find((x) => x.id === holdId && x.operatorId === operatorId);
  if (!h) throw new Error("hold not found");
  if (status === "confirmed" && holdState(h) === "expired") throw new Error("hold already expired");
  h.status = status;
  if (status === "confirmed") h.expiresAt = null;
  await write(db);
  return h;
}

/** [SIMULATED] A booking arrives from another channel (e.g. Bucketlistt) and takes seats. */
export async function addExternalBooking(operatorId: string, slot: Slot, seats: number) {
  const db = await read();
  const live = computeSlot(db, operatorId, slot);
  if (live.status === "cancelled") throw new Error("slot is cancelled");
  if (seats > live.seats_left) throw new Error(`only ${live.seats_left} seats left`);
  slotChange(db, operatorId, slot.id).externalSeats += seats;
  await write(db);
}

/**
 * Owner cancels a slot (e.g. river rising). Every active hold on it becomes slot_cancelled and
 * gets a reschedule DRAFT listing real open slots. The owner presses send.
 */
export async function cancelSlot(kb: OperatorKB, slotId: string, reason: string) {
  const operatorId = kb.operator.id;
  const slot = kb.slots.find((s) => s.id === slotId);
  if (!slot) throw new Error("unknown slot");
  const db = await read();
  const ch = slotChange(db, operatorId, slotId);
  ch.cancelled = true;
  ch.cancelReason = reason || null;
  const activity = kb.activities.find((a) => a.id === slot.activity_id);
  const affected = db.holds.filter((h) => h.operatorId === operatorId && h.slotId === slotId && isActive(h));
  const drafts: OutboxMessage[] = [];
  for (const h of affected) {
    h.status = "slot_cancelled";
    const alternatives = kb.slots
      .filter((s) => s.activity_id === slot.activity_id && s.id !== slotId && s.start > slot.start)
      .map((s) => ({ s, live: computeSlot(db, operatorId, s) }))
      .filter((x) => x.live.status === "open" && x.live.seats_left >= h.seats)
      .slice(0, 3);
    const alt = alternatives.length
      ? `Open slots for your group of ${h.seats}: ${alternatives.map((x) => fmt(x.s.start)).join(", ")}. Reply with the one you want.`
      : "We don't have another open slot for your group yet. The team will contact you.";
    const msg: OutboxMessage = {
      id: randomUUID(),
      operatorId,
      customerId: h.customerId,
      text: `Sorry, your ${activity?.name ?? "activity"} slot on ${fmt(slot.start)} is cancelled${reason ? ` (${reason})` : ""}. ${alt}`,
      reason: `slot ${slotId} cancelled`,
      status: "draft",
      createdAt: iso(),
    };
    db.outbox.push(msg);
    drafts.push(msg);
  }
  await write(db);
  return { affected: affected.length, drafts };
}

const fmt = (start: string) => start.replace("T", " ");

// ---------- enquiries ----------
export async function appendTurns(operatorId: string, customerId: string, channel: Enquiry["channel"], turns: EnquiryTurn[]) {
  const db = await read();
  let e = db.enquiries.find((x) => x.customerId === customerId && x.operatorId === operatorId);
  if (!e) {
    e = { id: randomUUID(), operatorId, customerId, channel, turns: [], createdAt: iso() };
    db.enquiries.push(e);
  }
  e.turns.push(...turns.map((t) => ({ ...t, channel: t.channel ?? channel })));
  await write(db);
  return e;
}

// ---------- questions inbox ----------
export async function addOpenQuestion(operatorId: string, customerId: string, question: string) {
  const db = await read();
  const q: OpenQuestion = {
    id: randomUUID(),
    operatorId,
    customerId,
    question,
    answer: null,
    mode: null,
    expiresAt: null,
    answeredAt: null,
    createdAt: iso(),
  };
  db.openQuestions.push(q);
  await write(db);
  return q;
}

const STOP = new Set(["the", "and", "you", "your", "are", "for", "can", "there", "is", "any", "what", "kya", "hai", "does", "have", "with", "will", "this", "that", "how"]);
const words = (s: string) =>
  new Set(s.toLowerCase().split(/[^a-z0-9ऀ-ॿ]+/).filter((w) => w.length > 2 && !STOP.has(w)));
function similar(a: string, b: string) {
  const A = words(a), B = words(b);
  if (!A.size || !B.size) return false;
  const inter = [...A].filter((w) => B.has(w)).length;
  return inter / Math.min(A.size, B.size) >= 0.6;
}

/** Group unanswered questions by similarity, most-asked first ("asked 4×"). Pure. */
export function groupQuestions(open: OpenQuestion[]) {
  const groups: { key: string; questions: OpenQuestion[] }[] = [];
  for (const q of open) {
    const g = groups.find((x) => similar(x.key, q.question));
    if (g) g.questions.push(q);
    else groups.push({ key: q.question, questions: [q] });
  }
  return groups
    .map((g) => ({ ...g, count: g.questions.length, customers: [...new Set(g.questions.map((q) => q.customerId))] }))
    .sort((a, b) => b.count - a.count);
}

export async function questionGroups(operatorId: string) {
  return groupQuestions(mine((await read()).openQuestions, operatorId).filter((q) => !q.answer));
}

/**
 * Owner answers a question.
 * - customer_only: reply goes to that customer only [SIMULATED WhatsApp]. The AI does NOT learn it.
 * - teach: reply goes to everyone who asked something similar, AND the AI may use it from now on
 *   (until expiresAt, if set). Nothing is learned without this explicit owner action.
 */
export async function answerQuestion(
  operatorId: string,
  questionId: string,
  answer: string,
  mode: "customer_only" | "teach",
  expiresAt: string | null,
) {
  if (!answer.trim()) throw new Error("answer is empty");
  const db = await read();
  const q = db.openQuestions.find((x) => x.id === questionId && x.operatorId === operatorId);
  if (!q) throw new Error("question not found");
  const targets =
    mode === "teach"
      ? db.openQuestions.filter((x) => x.operatorId === operatorId && !x.answer && (x.id === q.id || similar(q.question, x.question)))
      : [q];
  for (const t of targets) {
    t.answer = answer.trim();
    t.mode = t.id === q.id ? mode : "customer_only";
    t.expiresAt = t.id === q.id ? expiresAt : null;
    t.answeredAt = iso();
    db.outbox.push({
      id: randomUUID(),
      operatorId,
      customerId: t.customerId,
      text: `About your question "${t.question}": ${answer.trim()}`,
      reason: "owner answered an open question",
      status: "sent",
      createdAt: iso(),
    });
  }
  await write(db);
  return { answered: targets.length };
}

/** Owner-taught answers the AI may use right now (not expired). */
export async function taughtAnswers(operatorId: string, now = new Date()) {
  return mine((await read()).openQuestions, operatorId).filter(
    (q) => q.mode === "teach" && q.answer && (!q.expiresAt || new Date(q.expiresAt) > now),
  );
}

// ---------- follow-ups (handovers, callbacks, blocked replies) ----------
export async function addFollowUp(
  operatorId: string,
  customerId: string,
  kind: FollowUp["kind"],
  reason: string,
  urgency: FollowUp["urgency"],
) {
  const db = await read();
  const f: FollowUp = {
    id: randomUUID(),
    operatorId,
    customerId,
    kind,
    reason,
    urgency,
    owner: null,
    status: "open",
    createdAt: iso(),
  };
  db.followUps.push(f);
  await write(db);
  return f;
}

export async function updateFollowUp(operatorId: string, id: string, patch: { owner?: string | null; status?: "open" | "done" }) {
  const db = await read();
  const f = db.followUps.find((x) => x.id === id && x.operatorId === operatorId);
  if (!f) throw new Error("follow-up not found");
  if (patch.owner !== undefined) f.owner = patch.owner;
  if (patch.status) f.status = patch.status;
  await write(db);
  return f;
}

/** [SIMULATED] WhatsApp recap / message to a customer. */
export async function addOutbox(operatorId: string, customerId: string, text: string, reason: string, status: OutboxMessage["status"]) {
  const db = await read();
  const m: OutboxMessage = { id: randomUUID(), operatorId, customerId, text, reason, status, createdAt: iso() };
  db.outbox.push(m);
  await write(db);
  return m;
}

export async function sendDraft(operatorId: string, id: string, text?: string) {
  const db = await read();
  const m = db.outbox.find((x) => x.id === id && x.operatorId === operatorId);
  if (!m) throw new Error("message not found");
  if (text?.trim()) m.text = text.trim();
  m.status = "sent";
  await write(db);
  return m;
}

// ---------- funnel + dashboard ----------
export type Stage = "enquiry" | "qualified" | "held" | "confirmed" | "done" | "cancelled" | "lost";

/** One stage per customer, computed only from real events. */
export function customerStage(c: Customer, holds: Hold[], kb: OperatorKB, now = new Date()): Stage {
  const hs = holds.filter((h) => h.customerId === c.id);
  const start = (h: Hold) => kb.slots.find((s) => s.id === h.slotId)?.start ?? "";
  const confirmed = hs.filter((h) => h.status === "confirmed");
  if (confirmed.some((h) => start(h) && new Date(start(h)) < now)) return "done";
  if (confirmed.length) return "confirmed";
  if (hs.some((h) => holdState(h, now) === "held")) return "held";
  if (hs.some((h) => h.status === "released" || h.status === "slot_cancelled")) return "cancelled";
  if (hs.some((h) => holdState(h, now) === "expired")) return "lost";
  const p = c.profile;
  if (p.activity_id && p.date && p.group_size) return "qualified";
  return "enquiry";
}

/** Everything the owner screen needs for one operator. */
export async function dashboard(kb: OperatorKB) {
  const operatorId = kb.operator.id;
  const db = await read();
  const now = new Date();
  const holds = mine(db.holds, operatorId).map((h) => ({ ...h, state: holdState(h, now) }));
  const customers = mine(db.customers, operatorId).map((c) => ({ ...c, stage: customerStage(c, holds, kb, now) }));
  const stages: Stage[] = ["enquiry", "qualified", "held", "confirmed", "done", "cancelled", "lost"];
  const funnel = Object.fromEntries(stages.map((s) => [s, customers.filter((c) => c.stage === s).length])) as Record<Stage, number>;
  const enquiries = mine(db.enquiries, operatorId);
  const followUps = mine(db.followUps, operatorId);
  const outbox = mine(db.outbox, operatorId);
  const groups = groupQuestions(mine(db.openQuestions, operatorId).filter((q) => !q.answer));
  const soon = new Date(now.getTime() + 15 * 60_000);
  const expiringHolds = holds.filter((h) => h.state === "held" && h.expiresAt && new Date(h.expiresAt) <= soon);
  const urgency = { urgent: 0, normal: 1, low: 2 };

  const missed = mine(db.missedCalls, operatorId).sort((a, b) => b.at.localeCompare(a.at));
  const turnsOn = (ch: Channel) => (e: Enquiry) => e.turns.some((t) => (t.channel ?? e.channel) === ch && t.role === "customer");

  return {
    counts: {
      calls: enquiries.filter((e) => e.channel === "voice").length,
      chats: enquiries.filter((e) => e.channel === "chat").length,
      missed_calls: missed.length,
      whatsapp: enquiries.filter(turnsOn("whatsapp")).length,
      ai_replies: enquiries.reduce((n, e) => n + e.turns.filter((t) => t.role === "assistant").length, 0),
      blocked_replies: followUps.filter((f) => f.kind === "blocked_reply").length,
    },
    funnel,
    phoneLink: (() => {
      const ev = db.hookEvents.filter((e) => e.operatorId === operatorId || e.operatorId === null).sort((a, b) => b.at.localeCompare(a.at));
      const last = (hook: HookEvent["hook"]) => ev.find((e) => e.hook === hook && e.ok)?.at ?? null;
      return { recent: ev.slice(0, 12), lastMissedCallOk: last("missed-call"), lastAutoresponderOk: last("autoresponder") };
    })(),
    missedCalls: missed.map((m) => {
      const e = enquiries.find((x) => x.customerId === m.customerId);
      const replies = e?.turns.filter((t) => t.role === "customer" && (t.channel ?? e.channel) === "whatsapp" && t.at >= m.at) ?? [];
      return {
        ...m,
        replied: replies.length > 0,
        lastMessage: replies.at(-1)?.text ?? null,
        stage: customers.find((c) => c.id === m.customerId)?.stage ?? "enquiry",
      };
    }),
    needsYouNow: {
      followUps: followUps.filter((f) => f.status === "open").sort((a, b) => urgency[a.urgency] - urgency[b.urgency]),
      questionGroups: groups,
      expiringHolds,
      drafts: outbox.filter((m) => m.status === "draft"),
    },
    customers,
    enquiries,
    holds,
    slots: kb.slots.map((s) => ({ ...s, ...computeSlot(db, operatorId, s) })),
    answered: mine(db.openQuestions, operatorId).filter((q) => q.answer),
    followUps,
    outbox,
  };
}

// ---------- missed calls → WhatsApp [SIMULATED: no real phone or WhatsApp is connected] ----------
export const defaultMissedCallMessage = (business: string) =>
  `Namaste! Sorry we missed your call. This is ${business} on WhatsApp. How can we help you?`;

/** A real caller who misses you twice in a few minutes gets one WhatsApp message, not two. */
const REPEAT_WINDOW_MIN = 30;

/** Logs a missed call and writes the first WhatsApp message to the caller. */
export async function logMissedCall(kb: OperatorKB, phone: string, source: "phone" | "simulated" = "simulated") {
  const operatorId = kb.operator.id;
  const customerId = phone;
  if (source === "phone") {
    const since = new Date(Date.now() - REPEAT_WINDOW_MIN * 60_000).toISOString();
    const recent = (await read()).missedCalls.find((m) => m.operatorId === operatorId && m.customerId === customerId && m.at >= since);
    if (recent) return { call: recent, text: null as string | null, repeat: true };
  }
  await getOrCreateCustomer(operatorId, customerId);
  const custom = kb.settings.missed_call_message?.trim();
  const text = custom ? custom.replaceAll("{business}", kb.operator.name) : defaultMissedCallMessage(kb.operator.name);
  const at = iso();
  const db = await read();
  const call: MissedCall = { id: randomUUID(), operatorId, customerId, phone, at, source };
  db.missedCalls.push(call);
  await write(db);
  await appendTurns(operatorId, customerId, "whatsapp", [{ at, role: "assistant", text, sources: ["Missed-call message"] }]);
  return { call, text: text as string | null, repeat: false };
}

/** The desk only auto-replies on WhatsApp to people whose call was missed recently (never to friends or family). */
export async function activeMissedCall(operatorId: string, customerId: string, days = 7) {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const calls = (await read()).missedCalls
    .filter((m) => m.operatorId === operatorId && m.customerId === customerId && m.at >= since)
    .sort((a, b) => b.at.localeCompare(a.at));
  return calls[0] ?? null;
}

export async function setBotPaused(operatorId: string, customerId: string, paused: boolean) {
  const db = await read();
  for (const m of db.missedCalls) if (m.operatorId === operatorId && m.customerId === customerId) m.botPaused = paused;
  await write(db);
  return { ok: true, paused };
}

export type ThreadItem = {
  at: string;
  from: "customer" | "business";
  /** auto = missed-call message, faq = approved answer, ai = AI desk, owner = owner's own reply */
  kind: "customer" | "auto" | "faq" | "ai" | "owner";
  text: string;
  sources?: string[];
};

/** The customer's WhatsApp chat: desk turns on WhatsApp + every message the owner sent them. */
export async function whatsappThread(operatorId: string, customerId: string): Promise<ThreadItem[]> {
  const db = await read();
  const e = db.enquiries.find((x) => x.operatorId === operatorId && x.customerId === customerId);
  const turns: ThreadItem[] = (e?.turns ?? [])
    .filter((t) => (t.channel ?? e!.channel) === "whatsapp")
    .map((t) => ({
      at: t.at,
      from: t.role === "customer" ? "customer" : "business",
      kind:
        t.role === "customer"
          ? "customer"
          : t.sources?.includes("Missed-call message")
            ? "auto"
            : t.sources?.some((s) => s.startsWith("FAQ"))
              ? "faq"
              : "ai",
      text: t.text,
      sources: t.sources,
    }));
  const owner: ThreadItem[] = mine(db.outbox, operatorId)
    .filter((m) => m.customerId === customerId && m.status === "sent")
    .map((m) => ({ at: m.createdAt, from: "business", kind: "owner", text: m.text }));
  return [...turns, ...owner].sort((a, b) => a.at.localeCompare(b.at));
}

const MAX_HOOK_EVENTS = 100;
export async function logHook(e: Omit<HookEvent, "at">) {
  const db = await read();
  db.hookEvents = [...db.hookEvents, { ...e, at: iso() }].slice(-MAX_HOOK_EVENTS);
  await write(db);
}
