/**
 * Runtime store: customers (memory), enquiries, holds, open questions, follow-ups.
 *
 * v0 = a JSON file in data/runtime/ (gitignored). Good for local dev only.
 * TODO(friend): swap this file's internals for Supabase Postgres before deploying to Vercel.
 * Keep the exported function signatures the same so the AI code doesn't change.
 */
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { Slot } from "../kb/types";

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
export interface EnquiryTurn {
  at: string;
  role: "customer" | "assistant";
  text: string;
  tools?: { name: string; input: unknown; output: unknown }[];
  flagged?: string[];
}
export interface Enquiry {
  id: string;
  operatorId: string;
  customerId: string;
  channel: "chat" | "voice";
  status: "open" | "held" | "needs_human" | "done";
  turns: EnquiryTurn[];
  createdAt: string;
}
export interface Hold {
  id: string;
  operatorId: string;
  slotId: string;
  customerId: string;
  seats: number;
  status: "held" | "confirmed" | "released";
  createdAt: string;
}
export interface OpenQuestion {
  id: string;
  operatorId: string;
  customerId: string;
  question: string;
  answer: string | null;
  approved: boolean;
  createdAt: string;
}
export interface FollowUp {
  id: string;
  operatorId: string;
  customerId: string;
  reason: string;
  urgency: "low" | "normal" | "urgent";
  owner: string | null;
  status: "open" | "done";
  createdAt: string;
}

interface DB {
  customers: Customer[];
  enquiries: Enquiry[];
  holds: Hold[];
  openQuestions: OpenQuestion[];
  followUps: FollowUp[];
}

const FILE = path.join(process.cwd(), "data", "runtime", "store.json");
const empty = (): DB => ({ customers: [], enquiries: [], holds: [], openQuestions: [], followUps: [] });

function read(): DB {
  try {
    return { ...empty(), ...JSON.parse(fs.readFileSync(FILE, "utf8")) };
  } catch {
    return empty();
  }
}
function write(db: DB) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(db, null, 2));
}
const now = () => new Date().toISOString();

// ---------- customers / memory ----------
export function getOrCreateCustomer(operatorId: string, customerId: string): Customer {
  const db = read();
  let c = db.customers.find((x) => x.id === customerId && x.operatorId === operatorId);
  if (!c) {
    c = { id: customerId, operatorId, name: null, profile: {}, history: [], createdAt: now() };
    db.customers.push(c);
    write(db);
  }
  return c;
}

/** Updates memory and records every change (6 → 9 people) in history. */
export function updateCustomer(
  operatorId: string,
  customerId: string,
  patch: { name?: string | null } & CustomerProfile,
): Customer {
  const db = read();
  const c = db.customers.find((x) => x.id === customerId && x.operatorId === operatorId);
  if (!c) throw new Error("customer not found");
  const { name, ...profile } = patch;
  if (name !== undefined && name !== c.name) {
    c.history.push({ field: "name", from: c.name, to: name, at: now() });
    c.name = name;
  }
  for (const [k, v] of Object.entries(profile) as [keyof CustomerProfile, unknown][]) {
    if (v === undefined) continue;
    const before = c.profile[k];
    if (JSON.stringify(before) !== JSON.stringify(v)) {
      c.history.push({ field: k, from: before ?? null, to: v, at: now() });
      (c.profile as Record<string, unknown>)[k] = v;
    }
  }
  write(db);
  return c;
}

// ---------- seats / holds ----------
export function seatsLeft(slot: Slot): number {
  const db = read();
  const held = db.holds
    .filter((h) => h.slotId === slot.id && h.status !== "released")
    .reduce((n, h) => n + h.seats, 0);
  return Math.max(0, slot.capacity - slot.booked - held);
}

/**
 * Atomic-ish hold (single process). Replaces this customer's existing hold on the same slot,
 * so a group changing 6 → 9 is one hold, not two.
 */
export function createHold(
  operatorId: string,
  slot: Slot,
  customerId: string,
  seats: number,
): { ok: true; hold: Hold } | { ok: false; reason: string; seats_left: number } {
  if (slot.status !== "open") return { ok: false, reason: "slot is cancelled", seats_left: 0 };
  const db = read();
  const mine = db.holds.find(
    (h) => h.slotId === slot.id && h.customerId === customerId && h.status === "held",
  );
  const heldByOthers = db.holds
    .filter((h) => h.slotId === slot.id && h.status !== "released" && h !== mine)
    .reduce((n, h) => n + h.seats, 0);
  const left = Math.max(0, slot.capacity - slot.booked - heldByOthers);
  if (seats > left) return { ok: false, reason: "not enough seats", seats_left: left };
  if (mine) {
    mine.seats = seats;
    write(db);
    return { ok: true, hold: mine };
  }
  const hold: Hold = {
    id: randomUUID(),
    operatorId,
    slotId: slot.id,
    customerId,
    seats,
    status: "held",
    createdAt: now(),
  };
  db.holds.push(hold);
  write(db);
  return { ok: true, hold };
}

// ---------- enquiries ----------
export function appendTurns(
  operatorId: string,
  customerId: string,
  channel: Enquiry["channel"],
  turns: EnquiryTurn[],
  status?: Enquiry["status"],
) {
  const db = read();
  let e = db.enquiries.find(
    (x) => x.customerId === customerId && x.operatorId === operatorId && x.status !== "done",
  );
  if (!e) {
    e = { id: randomUUID(), operatorId, customerId, channel, status: "open", turns: [], createdAt: now() };
    db.enquiries.push(e);
  }
  e.turns.push(...turns);
  if (status) e.status = status;
  write(db);
  return e;
}

// ---------- open questions / follow-ups ----------
export function addOpenQuestion(operatorId: string, customerId: string, question: string) {
  const db = read();
  const q: OpenQuestion = {
    id: randomUUID(),
    operatorId,
    customerId,
    question,
    answer: null,
    approved: false,
    createdAt: now(),
  };
  db.openQuestions.push(q);
  write(db);
  return q;
}
export function approvedAnswers(operatorId: string) {
  return read().openQuestions.filter((q) => q.operatorId === operatorId && q.approved && q.answer);
}
export function addFollowUp(
  operatorId: string,
  customerId: string,
  reason: string,
  urgency: FollowUp["urgency"],
) {
  const db = read();
  const f: FollowUp = {
    id: randomUUID(),
    operatorId,
    customerId,
    reason,
    urgency,
    owner: null,
    status: "open",
    createdAt: now(),
  };
  db.followUps.push(f);
  write(db);
  return f;
}

/** Everything the operator screen needs for one operator. */
export function dashboard(operatorId: string) {
  const db = read();
  const mine = <T extends { operatorId: string }>(xs: T[]) => xs.filter((x) => x.operatorId === operatorId);
  return {
    customers: mine(db.customers),
    enquiries: mine(db.enquiries),
    holds: mine(db.holds),
    openQuestions: mine(db.openQuestions),
    followUps: mine(db.followUps),
  };
}
