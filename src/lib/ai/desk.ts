import type { OperatorKB } from "../kb/types.ts";
import * as store from "../store/index.ts";
import type { Channel } from "../store/index.ts";
import { listingFaqs } from "./faq-from-listing.ts";

/**
 * The desk's fixed, code-decided steps (no AI):
 * - who is calling → the first WhatsApp message (booking / returning / new customer)
 * - the 1 / 2 / 0 menu after it
 * - "0" / "talk to a person" at ANY time → a ticket with a number
 * Every text here quotes the operator's data or is fixed wording; nothing is made up.
 */

// ---------- who is calling ----------
export interface Booking {
  holdId: string;
  activity: string;
  start: string;
  seats: number;
  status: "held" | "confirmed";
}
export type Caller =
  | { kind: "booked"; name: string | null; bookings: Booking[] }
  | { kind: "returning"; name: string | null }
  | { kind: "new" };

/** Upcoming held (not expired) or confirmed seats, soonest first. */
export async function upcomingBookings(kb: OperatorKB, customerId: string, now = new Date()): Promise<Booking[]> {
  const { holds } = await store.callerRecord(kb.operator.id, customerId, now);
  const out: Booking[] = [];
  for (const h of holds) {
    if (h.state !== "held" && h.state !== "confirmed") continue;
    const slot = kb.slots.find((s) => s.id === h.slotId);
    if (!slot || slot.start < localNow(now)) continue;
    const a = kb.activities.find((x) => x.id === slot.activity_id);
    out.push({ holdId: h.id, activity: a?.name.trim() ?? slot.activity_id, start: slot.start, seats: h.seats, status: h.state });
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}

export async function lookupCaller(kb: OperatorKB, customerId: string, now = new Date()): Promise<Caller> {
  const rec = await store.callerRecord(kb.operator.id, customerId, now);
  const name = rec.customer?.name ?? null;
  const bookings = await upcomingBookings(kb, customerId, now);
  if (bookings.length) return { kind: "booked", name, bookings };
  if (rec.chatted || rec.holds.length || name) return { kind: "returning", name };
  return { kind: "new" };
}

// Slot times are local ISO strings without a zone ("2026-12-18T07:00"); compare in India time.
const localNow = (now: Date) => new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 16);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-12-18T07:30" → "18 Dec, 7:30 am" (no timezone maths: it's the operator's local time). */
export function when(start: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(start);
  if (!m) return start;
  const day = `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}`;
  if (!m[4]) return day;
  const h = Number(m[4]);
  return `${day}, ${h % 12 || 12}:${m[5]} ${h < 12 ? "am" : "pm"}`;
}
const bookingLine = (b: Booking) =>
  `${b.activity}, ${when(b.start)}, ${b.seats} seat${b.seats === 1 ? "" : "s"} (${b.status === "confirmed" ? "confirmed by the team" : "held, not yet confirmed"})`;

export const MENU_BOOKING = "Reply 1 for your booking";
export const MENU_NEW = "Reply 2 for a new booking or question";
export const MENU_PERSON = "Reply 0 any time to talk to a person";

/** Topics the customer can ask about, only from data the owner has filled in. */
function topics(kb: OperatorKB, today: string) {
  const keys = new Set(listingFaqs(kb, today).map((f) => f.key));
  const t = [
    ["data:price", "price"],
    ["data:includes", "what's included"],
    ["data:duration", "duration"],
    ["data:cancellation", "cancellation"],
    ["data:offers", "offers"],
    ["data:meeting_point", "meeting point"],
  ]
    .filter(([k]) => keys.has(k))
    .map(([, label]) => label);
  return t.slice(0, 4);
}

/** The first WhatsApp message after a missed call, depending on who called. */
export async function firstMessage(kb: OperatorKB, customerId: string, now = new Date()): Promise<string> {
  const caller = await lookupCaller(kb, customerId, now);
  const today = now.toISOString().slice(0, 10);
  const open = store.openingLine(kb);
  const hi = (name: string | null) => (name ? `Hi ${name.trim()}! ` : "Hi again! ");
  if (caller.kind === "booked") {
    const lines = caller.bookings.slice(0, 3).map((b) => `• ${bookingLine(b)}`);
    return [
      `${hi(caller.name)}${open}`,
      `We see your booking${caller.bookings.length > 1 ? "s" : ""} with us:`,
      ...lines,
      "",
      MENU_BOOKING,
      MENU_NEW,
      MENU_PERSON,
    ].join("\n");
  }
  const t = topics(kb, today);
  const trips = kb.activities.map((a) => a.name.trim()).filter(Boolean);
  return [
    caller.kind === "returning" ? `${hi(caller.name)}Welcome back. ${open}` : open,
    trips.length ? `Trips: ${trips.slice(0, 4).join(", ")}.` : null,
    t.length ? `Just type your question, e.g. ${t.join(", ")}.` : "Just type your question.",
    MENU_PERSON,
  ]
    .filter((x) => x !== null)
    .join("\n");
}

// ---------- replies the desk handles in code ----------
/** "0", "talk to a person", "customer care", "insaan se baat", "call me back"… */
const WANTS_PERSON = new RegExp(
  [
    String.raw`^\s*0\s*$`,
    String.raw`\b(talk|speak|connect|baat)\w*\b.{0,25}\b(person|human|someone|somebody|agent|staff|team|owner|manager|executive|insaan)\b`,
    String.raw`\b(human|real person|customer care|customer service|call me|call back|callback|insaan se|aadmi se|baat karni hai|baat karao)\b`,
  ].join("|"),
  "i",
);

/**
 * True when the customer asks for a person. A bare "0" right after the desk asked a question
 * (e.g. "how many children?") is an answer, not a request.
 */
export function wantsPerson(text: string, previous: string | null = null) {
  const t = text.trim();
  if (t === "0" && previous && /\?\s*$/.test(previous.trim()) && !previous.includes(MENU_PERSON)) return false;
  return WANTS_PERSON.test(t);
}

/**
 * Refund requests, complaints and legal threats always go to a person (docs/GUARDRAILS.md rule 5),
 * decided here in code rather than trusting the model to call request_human.
 * "What is the refund policy?" is a question, not a request: it's left to the FAQ.
 */
const REFUND_OR_COMPLAINT = /\b(refund|money back|paisa wapas|paise wapas|complain\w*|fraud|cheat\w*|scam|consumer court|police|lawyer|legal action)\b/i;
const SERIOUS = /\b(fraud|cheat\w*|scam|consumer court|police|lawyer|legal action)\b/i;
export function needsPersonForIssue(text: string) {
  return REFUND_OR_COMPLAINT.test(text) && !/\b(policy|rules)\b/i.test(text);
}

export interface DeskReply {
  reply: string;
  sources: string[];
  ticket?: { id: string; label: string; isNew: boolean };
}

/**
 * Handles a message in code if it's a menu choice or a request for a person; else null (→ FAQ / AI).
 * `previous` = the business's last message before this one (to know if the menu was just shown).
 */
export async function deskReply(input: {
  kb: OperatorKB;
  customerId: string;
  channel: Channel;
  text: string;
  previous: string | null;
  preview?: boolean;
  now?: Date;
}): Promise<DeskReply | null> {
  const { kb, customerId, text, previous, preview, now = new Date() } = input;
  const t = text.trim();
  const opId = kb.operator.id;
  const promise = kb.settings.callback_promise?.trim();
  const hours = kb.operator.office_hours?.trim();

  if (wantsPerson(t, previous)) {
    const reason = t === "0" ? "Customer asked to talk to a person" : `Customer asked for a person: "${t.slice(0, 200)}"`;
    if (preview) return { reply: "(preview) A ticket would be opened here.", sources: ["Desk: ticket"] };
    const { ticket, isNew } = await store.openTicket(opId, customerId, input.channel === "voice" ? "callback" : "handover", reason, "normal");
    const label = store.ticketLabel(ticket.number);
    const reply = [
      isNew ? `I've passed this to our team. Your ticket number is ${label}.` : `Your ticket ${label} is already with our team; I've added this message to it.`,
      promise ? promise.replace(/[\s.]+$/, "") + "." : "A person from our team will get back to you.",
      hours ? `Office hours: ${hours}.` : null,
      "Meanwhile you can keep asking me questions here.",
    ]
      .filter(Boolean)
      .join("\n");
    return { reply, sources: [`Desk: ticket ${label}`], ticket: { id: ticket.id, label, isNew } };
  }

  if (needsPersonForIssue(t)) {
    if (preview) return { reply: "(preview) A ticket would be opened here.", sources: ["Desk: ticket"] };
    const urgency = SERIOUS.test(t) ? "urgent" : "normal";
    const { ticket, isNew } = await store.openTicket(opId, customerId, input.channel === "voice" ? "callback" : "handover", `Refund / complaint: "${t.slice(0, 300)}"`, urgency);
    const label = store.ticketLabel(ticket.number);
    const reply = [
      `Sorry to hear that. A person from our team handles this, not me. ${isNew ? "Your ticket number is" : "I've added this to your ticket"} ${label}.`,
      promise ? promise.replace(/[\s.]+$/, "") + "." : "Our team will get back to you.",
      hours ? `Office hours: ${hours}.` : null,
    ]
      .filter(Boolean)
      .join("\n");
    return { reply, sources: [`Desk: ticket ${label}`], ticket: { id: ticket.id, label, isNew } };
  }

  const menuShown = !!previous && previous.includes(MENU_PERSON);
  if (!menuShown) return null;

  if (t === "1" && previous!.includes(MENU_BOOKING)) {
    const bookings = await upcomingBookings(kb, customerId, now);
    if (!bookings.length)
      return {
        reply: `I can't find an upcoming booking for this number. If you booked with another number, reply 0 and our team will check. Or just type your question.`,
        sources: ["Desk: booking lookup"],
      };
    return {
      reply: [
        `Your booking${bookings.length > 1 ? "s" : ""}:`,
        ...bookings.map((b) => `• ${bookingLine(b)}`),
        "",
        "What do you need? To change or cancel, just tell me and I'll open a ticket for the team. Reply 0 to talk to a person.",
      ].join("\n"),
      sources: ["Desk: booking lookup"],
    };
  }

  if (t === "2" && previous!.includes(MENU_NEW)) {
    const trips = kb.activities.map((a) => a.name.trim()).filter(Boolean);
    return {
      reply: trips.length
        ? `Great! We have: ${trips.join(", ")}.\nWhich one, which date, and how many people?`
        : "Great! Which activity, which date, and how many people?",
      sources: ["Desk: new booking"],
    };
  }
  return null;
}
