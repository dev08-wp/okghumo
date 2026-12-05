"use client";

// Listing form: pick from a list first, type only if it's not there.
// Safety fields are either a number or explicitly "Not decided" (→ the AI says it doesn't know).
// Saving is BLOCKED while two fields contradict each other (conflict check, server side).
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { Activity, Offer, OperatorKB, Slot } from "../types";
import { Btn, PageSkeleton, Pill, Rise, RiverLine, Section, TopBar, post, useOperator } from "../ui";

// Pick-list vocabularies (UI options the owner chooses from, not operator facts).
const INCLUDE_OPTIONS = ["Transport", "Safety gear", "Certified guide", "Meals", "Stay", "Photos", "Videos", "Wetsuit", "Entry tickets", "Permits", "Insurance"];
const CONDITION_OPTIONS = ["pregnancy", "heart condition", "epilepsy", "recent surgery", "high blood pressure", "back injury", "severe asthma"];
const DOCUMENT_OPTIONS = ["Government ID", "Permit", "Medical certificate", "Parental consent"];
const MEAL_OPTIONS = ["breakfast", "lunch", "dinner", "snacks"];
const STAY_OPTIONS = ["hotel", "camp", "homestay", "houseboat", "guest house"];
const LANG_OPTIONS = ["Hindi", "English", "Hinglish", "Gujarati", "Marathi", "Punjabi"];

type Conflict = { activity_id: string | null; field: string; message: string };
type Save = (b: Record<string, unknown>) => Promise<{ ok?: boolean; createdId?: string } | null>;

// Every form on this page reports its unsaved changes here, so one "Save all changes" bar at the
// bottom can save them together, and leaving the page with unsaved work asks first.
type Pending = { label: string; save: () => Promise<unknown> };
const DirtyCtx = createContext<(key: string, p: Pending | null) => void>(() => {});
function useDirty(key: string, label: string, dirty: boolean, save: () => Promise<unknown>) {
  const report = useContext(DirtyCtx);
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });
  useEffect(() => {
    report(key, dirty ? { label, save: () => saveRef.current() } : null);
  }, [key, label, dirty, report]);
  useEffect(() => () => report(key, null), [key, report]);
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
type Toast = { tone: "ok" | "bad"; text: string; conflicts?: Conflict[] };

export default function Listings() {
  const [op, ops, choose] = useOperator();
  const [kb, setKb] = useState<OperatorKB | null>(null);
  const [undecided, setUndecided] = useState<Record<string, string[]>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<Conflict[]>([]);
  const [toast, setToast] = useState<Toast | null>(null);
  const [pending, setPending] = useState<Record<string, Pending>>({});
  const [savingAll, setSavingAll] = useState(false);
  const report = useCallback((key: string, p: Pending | null) => {
    setPending((prev) => {
      if (!p && !(key in prev)) return prev;
      const next = { ...prev };
      if (p) next[key] = p;
      else delete next[key];
      return next;
    });
  }, []);
  const dirtyCount = Object.keys(pending).length;

  useEffect(() => {
    if (!dirtyCount) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirtyCount]);

  useEffect(() => {
    if (toast?.tone !== "ok") return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const load = useCallback(() => {
    if (!op) return;
    fetch(`/api/listing?operatorId=${op}`)
      .then((r) => r.json())
      .then((d) => {
        setKb(d.kb);
        setUndecided(d.undecided);
        setConflicts(d.conflicts);
      });
  }, [op]);
  useEffect(load, [load]);

  const save: Save = async (body) => {
    try {
      const r = await post("/api/listing", { operatorId: op, ...body }, "PUT");
      setConflicts([]);
      setToast({ tone: "ok", text: "Saved. The AI uses this from the next message." });
      load();
      return r;
    } catch (e) {
      const data = (e as { data?: { conflicts?: Conflict[]; error?: unknown } }).data;
      if (data?.conflicts) {
        setConflicts(data.conflicts);
        setToast({ tone: "bad", text: "Not saved. These answers contradict each other, pick one value for each:", conflicts: data.conflicts });
      } else {
        const issues = Array.isArray(data?.error) ? (data.error as { path?: unknown[]; message?: string }[]) : null;
        setToast({
          tone: "bad",
          text: issues
            ? `Not saved: ${issues.map((i) => `${(i.path ?? []).slice(-1).join("") || "field"}: ${i.message}`).join("; ")}`
            : `Not saved: ${typeof data?.error === "string" ? data.error : e instanceof Error ? e.message : String(e)}`,
        });
      }
      return null;
    }
  };

  const saveAll = async () => {
    setSavingAll(true);
    const parts = Object.values(pending);
    let failed = false;
    for (const p of parts) {
      if (!(await p.save())) {
        failed = true;
        break;
      }
    }
    setSavingAll(false);
    if (!failed) setToast({ tone: "ok", text: `Saved ${parts.map((p) => p.label).join(", ")}. The AI uses this from the next message.` });
  };

  const pick = (id: string) => {
    if (pending.activity && !confirm("You have unsaved changes to this listing. Switch anyway and lose them?")) return;
    setSelected(id);
  };

  if (!kb || !op)
    return (
      <>
        <TopBar op={op} ops={ops} choose={choose} here="listings" />
        <PageSkeleton />
      </>
    );
  // Show the first listing's form straight away, so it's obvious where trip details go.
  const activity = kb.activities.find((a) => a.id === selected) ?? kb.activities[0] ?? null;

  return (
    <DirtyCtx.Provider value={report}>
    <TopBar op={op} ops={ops} choose={choose} here="listings" />
    <main className={`mx-auto w-full max-w-5xl space-y-6 px-4 py-8 ${dirtyCount || toast ? "pb-40" : ""}`}>
      <header className="space-y-2">
        <Rise>
          <p className="text-sm text-silt">{kb.operator.name}</p>
        </Rise>
        <Rise i={1}>
          <h1 className="font-display text-4xl font-bold tracking-tight md:text-5xl">Listings and settings</h1>
          <RiverLine className="mt-1" />
        </Rise>
        <p className="text-xs text-silt">
          Everything here is a made-up CONCEPT operator. Leave a field “Not decided” if you don&apos;t know it: the AI will then say it doesn&apos;t know.
        </p>
        {conflicts.length > 0 && (
          <div className="rounded border border-danger/40 bg-danger/10 p-2 text-sm">
            <b>These fields contradict each other. Pick one value for each:</b>
            <ul className="ml-4 list-disc">
              {conflicts.map((c, i) => (
                <li key={i}>
                  {c.activity_id && <b>{c.activity_id}: </b>}
                  {c.message}
                </li>
              ))}
            </ul>
          </div>
        )}
      </header>

      <Section title="Trips and activities">
        {kb.activities.length === 0 && (
          <div className="mb-2 rounded-xl border border-jacket/30 border-l-4 border-l-jacket bg-jacket-wash/60 px-4 py-3">
            <p className="font-medium">Add your first trip or activity</p>
            <p className="text-sm text-silt">
              Pick the type, type its name and press Enter. Its full form (price, ages, plan, stay, food, photos) opens right below.
            </p>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {kb.activities.map((a) => (
            <button
              key={a.id}
              onClick={() => pick(a.id)}
              className={`press rounded-lg border px-3 py-1.5 text-sm ${activity?.id === a.id ? "border-river bg-river text-white" : "border-river/20 bg-white"}`}
            >
              {a.name} <span className="opacity-70">({a.type === "multi_day_trip" ? "trip" : "activity"})</span>
              {undecided[a.id]?.length ? <span className="ml-1 text-jacket">· {undecided[a.id].length} not decided</span> : null}
            </button>
          ))}
        </div>
        <NewListing onCreate={async (type, name) => {
          if (pending.activity && !confirm("You have unsaved changes to the open listing. Create a new one and lose them?")) return;
          const r = await save({ kind: "new_activity", type, name });
          if (r?.createdId) {
            setSelected(r.createdId);
            setTimeout(() => document.getElementById("listing-form")?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
          }
        }} />
      </Section>

      {activity && (
        <ActivityForm
          key={activity.id + (activity.last_checked ?? "")}
          a={activity}
          undecided={undecided[activity.id] ?? []}
          onSave={(data) => save({ kind: "activity", data })}
          onDelete={() => {
            if (confirm(`Delete ${activity.name} and its slots?`)) save({ kind: "delete_activity", id: activity.id }).then(() => setSelected(null));
          }}
        />
      )}
      {activity && <Slots a={activity} slots={kb.slots.filter((s) => s.activity_id === activity.id)} save={save} />}
      {activity && <AskTheAI operatorId={op} />}

      <Faqs kb={kb} save={save} />
      <Offers kb={kb} save={save} />
      <OperatorSettings kb={kb} save={save} />
    </main>

    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex flex-col items-center gap-2 px-3 pb-3">
      {toast && (
        <div
          role="status"
          className={`enter pointer-events-auto w-full max-w-2xl rounded-xl px-4 py-3 text-sm shadow-xl ${toast.tone === "ok" ? "bg-rapid text-white" : "border border-danger/30 bg-white text-danger"}`}
        >
          <div className="flex items-start gap-3">
            <p className="flex-1">{toast.text}</p>
            <button className="text-xs underline opacity-80" onClick={() => setToast(null)}>
              Close
            </button>
          </div>
          {toast.conflicts && (
            <ul className="ml-4 mt-1 list-disc text-river">
              {toast.conflicts.map((c, i) => (
                <li key={i}>{c.message}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      {dirtyCount > 0 && (
        <div className="enter pointer-events-auto flex w-full max-w-2xl flex-wrap items-center gap-3 rounded-xl bg-river px-4 py-3 text-white shadow-2xl">
          <span className="h-2 w-2 rounded-full bg-jacket" aria-hidden />
          <p className="flex-1 text-sm">
            Unsaved changes: <b>{Object.values(pending).map((p) => p.label).join(", ")}</b>
          </p>
          <Btn kind="act" disabled={savingAll} onClick={saveAll}>
            {savingAll ? "Saving…" : "Save all changes"}
          </Btn>
        </div>
      )}
    </div>
    </DirtyCtx.Provider>
  );
}

// ---------- small field helpers ----------
function NumOrUndecided({ label, value, onChange, unit }: { label: string; value: number | null; onChange: (v: number | null) => void; unit?: string }) {
  // Unticking "Not decided" never invents a value: the field stays null until the owner types one.
  const [editing, setEditing] = useState(false);
  const open = value !== null || editing;
  return (
    <label className="block text-sm">
      <span className="text-river">{label}</span>
      <div className="flex items-center gap-2">
        <input
          type="number"
          className="w-28 rounded-lg border border-river/20 bg-white px-2 py-1 disabled:border-dashed disabled:bg-glacier"
          value={value ?? ""}
          disabled={!open}
          placeholder={open ? "type it" : ""}
          onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
        />
        {unit}
        <label className="flex items-center gap-1 text-xs text-silt">
          <input
            type="checkbox"
            checked={!open}
            onChange={(e) => {
              setEditing(!e.target.checked);
              if (e.target.checked) onChange(null);
            }}
          />
          Not decided
        </label>
      </div>
    </label>
  );
}

function TextOrNull({ label, value, onChange, area, placeholder }: { label: string; value: string | null; onChange: (v: string | null) => void; area?: boolean; placeholder?: string }) {
  const El = area ? "textarea" : "input";
  return (
    <label className="block text-sm">
      <span className="text-river">{label}</span>
      <El
        className="w-full rounded-lg border border-river/20 bg-white px-2 py-1"
        value={value ?? ""}
        placeholder={placeholder ?? "Not decided"}
        onChange={(e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(e.target.value.trim() === "" ? null : e.target.value)}
      />
    </label>
  );
}

/** Pick from chips; "+ Other" lets the owner type. null = not decided. */
function Chips({ label, options, value, onChange, allowNull = true }: { label: string; options: string[]; value: string[] | null; onChange: (v: string[] | null) => void; allowNull?: boolean }) {
  const [other, setOther] = useState("");
  const list = value ?? [];
  const all = [...new Set([...options, ...list])];
  const toggle = (o: string) => onChange(list.includes(o) ? list.filter((x) => x !== o) : [...list, o]);
  return (
    <div className="text-sm">
      <span className="text-river">{label}</span>
      {allowNull && value === null ? (
        <div>
          <span className="text-xs text-silt">Not decided </span>
          <Btn onClick={() => onChange([])}>Set it</Btn>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-1">
          {all.map((o) => (
            <button
              key={o}
              type="button"
              onClick={() => toggle(o)}
              className={`rounded-full border px-2 py-0.5 text-xs ${list.includes(o) ? "border-river bg-river text-white" : "bg-white"}`}
            >
              {o}
            </button>
          ))}
          <input
            className="w-28 rounded-lg border border-river/20 bg-white px-1 text-xs"
            placeholder="+ Other, Enter"
            value={other}
            onChange={(e) => setOther(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && other.trim()) {
                e.preventDefault();
                onChange([...list, other.trim()]);
                setOther("");
              }
            }}
          />
          {allowNull && (
            <button type="button" className="text-xs text-silt underline" onClick={() => onChange(null)}>
              mark not decided
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ---------- sections ----------
function NewListing({ onCreate }: { onCreate: (type: Activity["type"], name: string) => void }) {
  const [name, setName] = useState("");
  const [type, setType] = useState<Activity["type"]>("day_activity");
  return (
    <form
      className="mt-3 flex flex-wrap items-center gap-2 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim().length < 2) return;
        onCreate(type, name.trim());
        setName("");
      }}
    >
      <select className="rounded-lg border border-river/20 bg-white px-2 py-1" value={type} onChange={(e) => setType(e.target.value as Activity["type"])}>
        <option value="day_activity">Day activity (slots)</option>
        <option value="multi_day_trip">Multi-day trip (departures)</option>
      </select>
      <input className="rounded-lg border border-river/20 bg-white px-2 py-1" placeholder="Name, e.g. the trip title" value={name} onChange={(e) => setName(e.target.value)} />
      <Btn kind="primary" type="submit" disabled={name.trim().length < 2}>
        + New listing
      </Btn>
    </form>
  );
}

function ActivityForm({
  a,
  undecided,
  onSave,
  onDelete,
}: {
  a: Activity;
  undecided: string[];
  onSave: (a: Activity) => ReturnType<Save>;
  onDelete: () => void;
}) {
  const [f, setF] = useState<Activity>(a);
  const set = <K extends keyof Activity>(k: K, v: Activity[K]) => setF((x) => ({ ...x, [k]: v }));
  const rule = <K extends keyof Activity["rules"]>(k: K, v: Activity["rules"][K]) => setF((x) => ({ ...x, rules: { ...x.rules, [k]: v } }));
  const trip = f.type === "multi_day_trip";
  const dirty = !same(f, a);
  useDirty("activity", a.name, dirty, () => onSave(f));

  return (
    <Section title={`Edit: ${a.name}`} className="scroll-mt-20" id="listing-form">
      {undecided.length > 0 && (
        <p className="mb-2 rounded bg-jacket-wash p-2 text-xs">
          The AI will say “I don&apos;t know” for: <b>{undecided.join(", ")}</b>
        </p>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        <TextOrNull label="Name" value={f.name} onChange={(v) => set("name", v ?? "")} />
        <TextOrNull label="Location" value={f.location} onChange={(v) => set("location", v)} />
        {trip && (
          <>
            <TextOrNull label="Route from" value={f.route?.from ?? null} onChange={(v) => set("route", { from: v, to: f.route?.to ?? null })} />
            <TextOrNull label="Route to" value={f.route?.to ?? null} onChange={(v) => set("route", { from: f.route?.from ?? null, to: v })} />
          </>
        )}
        <div className="md:col-span-2">
          <TextOrNull area label="Description" value={f.description} onChange={(v) => set("description", v)} />
        </div>
        <NumOrUndecided label="Price" unit="₹" value={f.price_inr} onChange={(v) => set("price_inr", v)} />
        <label className="block text-sm">
          <span className="text-river">Price is</span>
          <select className="block rounded-lg border border-river/20 bg-white px-2 py-1" value={f.price_note ?? ""} onChange={(e) => set("price_note", e.target.value || null)}>
            <option value="">Not decided</option>
            <option>per person</option>
            <option>per group</option>
            <option>per couple</option>
          </select>
        </label>
        {trip ? (
          <NumOrUndecided label="Duration" unit="days" value={f.duration_days} onChange={(v) => set("duration_days", v)} />
        ) : (
          <NumOrUndecided label="Duration" unit="min" value={f.duration_min} onChange={(v) => set("duration_min", v)} />
        )}
      </div>

      <div className="mt-3 space-y-2">
        <Chips label="Included" options={INCLUDE_OPTIONS} value={f.includes} onChange={(v) => set("includes", v)} />
        <Chips label="Not included (extra cost)" options={INCLUDE_OPTIONS} value={f.excludes} onChange={(v) => set("excludes", v)} />
        <Chips label="Documents needed" options={DOCUMENT_OPTIONS} value={f.documents_needed} onChange={(v) => set("documents_needed", v)} />
      </div>

      <h3 className="mt-4 font-semibold">Safety rules (required: a number, or “Not decided”)</h3>
      <div className="grid gap-3 md:grid-cols-3">
        <NumOrUndecided label="Min age" unit="yrs" value={f.rules.min_age} onChange={(v) => rule("min_age", v)} />
        <NumOrUndecided label="Max age" unit="yrs" value={f.rules.max_age} onChange={(v) => rule("max_age", v)} />
        <NumOrUndecided label="Parent must come if under" unit="yrs" value={f.rules.guardian_required_under} onChange={(v) => rule("guardian_required_under", v)} />
        <NumOrUndecided label="Min weight" unit="kg" value={f.rules.min_weight_kg} onChange={(v) => rule("min_weight_kg", v)} />
        <NumOrUndecided label="Max weight" unit="kg" value={f.rules.max_weight_kg} onChange={(v) => rule("max_weight_kg", v)} />
      </div>
      <div className="mt-2">
        <Chips label="Health conditions that are a hard NO" options={CONDITION_OPTIONS} value={f.rules.blocked_conditions} onChange={(v) => rule("blocked_conditions", v ?? [])} allowNull={false} />
        <p className="text-xs text-silt">Any other health condition a customer mentions always goes to your staff.</p>
      </div>

      {trip && <Itinerary f={f} set={set} />}

      <h3 className="mt-4 font-semibold">Photos & videos</h3>
      <Media f={f} set={set} />

      <div className="mt-4 flex gap-2">
        <Btn kind="primary" onClick={() => onSave(f)}>
          {dirty ? "Save this listing" : "Mark as checked today"}
        </Btn>
        <Btn kind="danger" onClick={onDelete}>
          Delete listing
        </Btn>
      </div>
    </Section>
  );
}

function Itinerary({ f, set }: { f: Activity; set: <K extends keyof Activity>(k: K, v: Activity[K]) => void }) {
  const days = f.itinerary ?? [];
  const upd = (i: number, patch: Partial<(typeof days)[number]>) => set("itinerary", days.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  return (
    <>
      <h3 className="mt-4 font-semibold">Day-by-day plan</h3>
      <div className="space-y-2">
        {days.map((d, i) => (
          <div key={i} className="rounded border p-2">
            <div className="flex items-center justify-between">
              <b>Day {d.day}</b>
              <button className="text-xs text-danger underline" onClick={() => set("itinerary", days.filter((_, j) => j !== i).map((x, j) => ({ ...x, day: j + 1 })))}>
                remove
              </button>
            </div>
            <div className="grid gap-2 md:grid-cols-2">
              <TextOrNull label="Title / where" value={d.title} onChange={(v) => upd(i, { title: v })} />
              <label className="block text-sm">
                <span className="text-river">Stay type</span>
                <input
                  list="stay-types"
                  className="w-full rounded-lg border border-river/20 bg-white px-2 py-1"
                  placeholder="Not decided (pick or type)"
                  value={d.stay?.type ?? ""}
                  onChange={(e) => upd(i, { stay: { name: d.stay?.name ?? null, room: d.stay?.room ?? null, type: e.target.value || null } })}
                />
              </label>
              <TextOrNull label="Stay name" value={d.stay?.name ?? null} onChange={(v) => upd(i, { stay: { type: d.stay?.type ?? null, room: d.stay?.room ?? null, name: v } })} />
              <TextOrNull label="Room (e.g. twin sharing)" value={d.stay?.room ?? null} onChange={(v) => upd(i, { stay: { type: d.stay?.type ?? null, name: d.stay?.name ?? null, room: v } })} />
            </div>
            <Chips label="Meals included" options={MEAL_OPTIONS} value={d.meals} onChange={(v) => upd(i, { meals: v })} />
            <TextOrNull label="Food note (veg / non-veg / Jain)" value={d.food_note} onChange={(v) => upd(i, { food_note: v })} />
            <Chips label="Activities that day" options={[]} value={d.activities} onChange={(v) => upd(i, { activities: v ?? [] })} allowNull={false} />
          </div>
        ))}
      </div>
      <datalist id="stay-types">
        {STAY_OPTIONS.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      <Btn className="mt-2" onClick={() => set("itinerary", [...days, { day: days.length + 1, title: null, stay: null, meals: null, food_note: null, activities: [] }])}>
        + Add day
      </Btn>
    </>
  );
}

function Media({ f, set }: { f: Activity; set: <K extends keyof Activity>(k: K, v: Activity[K]) => void }) {
  const [url, setUrl] = useState("");
  const [kind, setKind] = useState<"image" | "video">("image");
  return (
    <div className="text-sm">
      {f.media.map((m, i) => (
        <div key={i} className="flex items-center gap-2">
          <Pill>{m.kind}</Pill>
          <a className="truncate underline" href={m.url} target="_blank" rel="noreferrer">
            {m.url}
          </a>
          <button className="text-xs text-danger underline" onClick={() => set("media", f.media.filter((_, j) => j !== i))}>
            remove
          </button>
        </div>
      ))}
      <div className="mt-1 flex flex-wrap gap-2">
        <select className="rounded-lg border border-river/20 bg-white px-1" value={kind} onChange={(e) => setKind(e.target.value as "image" | "video")}>
          <option value="image">Photo</option>
          <option value="video">Video</option>
        </select>
        <input className="flex-1 rounded-lg border border-river/20 bg-white px-2 py-1" placeholder="Link to photo/video (upload: TODO friend)" value={url} onChange={(e) => setUrl(e.target.value)} />
        <Btn disabled={!url.trim()} onClick={() => { set("media", [...f.media, { kind, url: url.trim(), caption: null }]); setUrl(""); }}>
          Add
        </Btn>
      </div>
    </div>
  );
}

function Slots({ a, slots, save }: { a: Activity; slots: Slot[]; save: Save }) {
  const [start, setStart] = useState("");
  const [capacity, setCapacity] = useState("");
  const [booked, setBooked] = useState("0");
  const add = () =>
    save({
      kind: "slot",
      data: { id: `${a.id}-${start.replace(/[^0-9]/g, "")}`, activity_id: a.id, start, capacity: Number(capacity), booked: Number(booked || 0), status: "open" },
    }).then((r) => {
      if (r) {
        setStart("");
        setCapacity("");
        setBooked("0");
      }
      return r;
    });
  useDirty("slot", a.type === "multi_day_trip" ? "new departure" : "new slot", !!(start && capacity), add);
  return (
    <Section title={a.type === "multi_day_trip" ? "Departures" : "Slots"}>
      {slots.length === 0 && <p className="text-sm text-silt">None yet: the AI won&apos;t offer any time.</p>}
      {slots.map((s) => (
        <div key={s.id} className="flex items-center gap-2 text-sm">
          {s.start.replace("T", " ")} · capacity {s.capacity} · already booked {s.booked}
          <button className="text-xs text-danger underline" onClick={() => save({ kind: "delete_slot", id: s.id })}>
            remove
          </button>
        </div>
      ))}
      <div className="mt-2 flex flex-wrap items-end gap-2 text-sm">
        <label>
          Start
          <input type="datetime-local" className="block rounded-lg border border-river/20 bg-white px-1" value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label>
          Capacity
          <input type="number" className="block w-20 rounded-lg border border-river/20 bg-white px-1" value={capacity} onChange={(e) => setCapacity(e.target.value)} />
        </label>
        <label>
          Already booked
          <input type="number" className="block w-20 rounded-lg border border-river/20 bg-white px-1" value={booked} onChange={(e) => setBooked(e.target.value)} />
        </label>
        <Btn
          disabled={!start || !capacity}
          onClick={add}
        >
          + Add
        </Btn>
      </div>
    </Section>
  );
}

/** Approved answers to common questions. Sent word for word, before the AI is asked. */
function Faqs({ kb, save }: { kb: OperatorKB; save: Save }) {
  const [q, setQ] = useState("");
  const [a, setA] = useState("");
  const [expires, setExpires] = useState("");
  const add = () =>
    save({ kind: "faq_add", q: q.trim(), a: a.trim(), expires_at: expires || null }).then((r) => {
      if (r) {
        setQ("");
        setA("");
        setExpires("");
      }
      return r;
    });
  const ready = q.trim().length >= 3 && !!a.trim();
  useDirty("faq", "new FAQ", ready, add);
  const today = new Date().toISOString().slice(0, 10);
  return (
    <Section title="FAQ: answers sent word for word" aside={kb.faq.length ? `${kb.faq.length} saved` : undefined}>
      <p className="mb-3 text-sm text-silt">
        When a customer asks one of these, they get your answer exactly as written, without the AI. Questions about a specific person or group
        (ages, health, group size) always go to the AI and its rules instead.
      </p>
      {kb.faq.length > 0 && (
        <ul className="mb-3 divide-y divide-mist">
          {kb.faq.map((f) => (
            <li key={f.q} className="py-2 text-sm">
              <div className="flex items-start gap-2">
                <div className="flex-1">
                  <p className="font-medium">{f.q}</p>
                  <p className="text-silt">{f.a}</p>
                  {f.expires_at && (
                    <p className={`text-xs ${f.expires_at < today ? "text-danger" : "text-silt"}`}>
                      {f.expires_at < today ? "Expired" : "Used until"} {f.expires_at}
                    </p>
                  )}
                </div>
                <button className="text-xs text-danger underline" onClick={() => save({ kind: "faq_delete", q: f.q })}>
                  remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="grid gap-2 text-sm md:grid-cols-2">
        <TextOrNull label="Question customers ask" value={q || null} onChange={(v) => setQ(v ?? "")} placeholder="e.g. Is there parking?" />
        <TextOrNull label="Your answer" value={a || null} onChange={(v) => setA(v ?? "")} placeholder="Exactly what customers should read" area />
        <label className="block">
          <span className="text-river">Stop using it after (optional)</span>
          <input type="date" className="block rounded-lg border border-river/20 bg-white px-2 py-1" value={expires} onChange={(e) => setExpires(e.target.value)} />
        </label>
      </div>
      <Btn className="mt-2" kind="primary" disabled={!ready} onClick={add}>
        + Add FAQ
      </Btn>
    </Section>
  );
}

const BLANK_OFFER: Offer = { id: "", text: "", activity_ids: null, min_group_size: null, valid_from: null, valid_to: null };
function Offers({ kb, save }: { kb: OperatorKB; save: Save }) {
  const [o, setO] = useState<Offer>(BLANK_OFFER);
  const add = () =>
    save({ kind: "offer", data: { ...o, text: o.text.trim(), id: `offer-${Date.now()}` } }).then((r) => {
      if (r) setO(BLANK_OFFER);
      return r;
    });
  useDirty("offer", "new offer", !!o.text.trim(), add);
  return (
    <Section title="Offers (the AI mentions one only when all its conditions are met)">
      {kb.offers.length === 0 && <p className="text-sm text-silt">No offers: the AI offers no discounts.</p>}
      {kb.offers.map((x) => (
        <div key={x.id} className="text-sm">
          <b>{x.text}</b> · {x.activity_ids ? x.activity_ids.join(", ") : "all listings"}
          {x.min_group_size !== null && ` · group ${x.min_group_size}+`}
          {(x.valid_from || x.valid_to) && ` · ${x.valid_from ?? "…"} to ${x.valid_to ?? "…"}`}{" "}
          <button className="text-xs text-danger underline" onClick={() => save({ kind: "delete_offer", id: x.id })}>
            remove
          </button>
        </div>
      ))}
      <div className="mt-2 grid gap-2 text-sm md:grid-cols-2">
        <input className="rounded-lg border border-river/20 bg-white px-2 py-1" placeholder="Offer text the AI may say" value={o.text} onChange={(e) => setO({ ...o, text: e.target.value })} />
        <select
          className="rounded-lg border border-river/20 bg-white px-2 py-1"
          value={o.activity_ids?.[0] ?? ""}
          onChange={(e) => setO({ ...o, activity_ids: e.target.value ? [e.target.value] : null })}
        >
          <option value="">All listings</option>
          {kb.activities.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <NumOrUndecided label="Min group size (Not decided = any size)" value={o.min_group_size} onChange={(v) => setO({ ...o, min_group_size: v })} />
        <div className="flex gap-2">
          <label>
            From
            <input type="date" className="block rounded-lg border border-river/20 bg-white px-1" value={o.valid_from ?? ""} onChange={(e) => setO({ ...o, valid_from: e.target.value || null })} />
          </label>
          <label>
            To
            <input type="date" className="block rounded-lg border border-river/20 bg-white px-1" value={o.valid_to ?? ""} onChange={(e) => setO({ ...o, valid_to: e.target.value || null })} />
          </label>
        </div>
      </div>
      <Btn className="mt-2" disabled={!o.text.trim()} onClick={add}>
        + Add offer
      </Btn>
    </Section>
  );
}

function OperatorSettings({ kb, save }: { kb: OperatorKB; save: Save }) {
  const [operator, setOperator] = useState(kb.operator);
  const [settings, setSettings] = useState(kb.settings);
  const [policies, setPolicies] = useState(kb.policies);
  const [staff, setStaff] = useState("");
  useDirty("operator", "business details", !same(operator, kb.operator), () => save({ kind: "operator", data: operator }));
  useDirty("settings", "AI desk settings", !same(settings, kb.settings), () => save({ kind: "settings", data: settings }));
  useDirty("policies", "policies", !same(policies, kb.policies), () => save({ kind: "policies", data: policies }));
  return (
    <Section title="Business, AI desk settings & policies">
      <div className="grid gap-3 md:grid-cols-2">
        <TextOrNull label="Business name" value={operator.name} onChange={(v) => setOperator({ ...operator, name: v ?? "" })} />
        <TextOrNull label="Location" value={operator.location} onChange={(v) => setOperator({ ...operator, location: v })} />
        <TextOrNull label="Office hours" value={operator.office_hours} onChange={(v) => setOperator({ ...operator, office_hours: v })} placeholder="e.g. as you'd say it to a customer" />
        <TextOrNull label="Owner name" value={operator.owner_name} onChange={(v) => setOperator({ ...operator, owner_name: v })} />
        <Chips label="Languages the AI speaks" options={LANG_OPTIONS} value={operator.languages} onChange={(v) => setOperator({ ...operator, languages: v ?? [] })} allowNull={false} />
      </div>
      <Btn className="mt-2" onClick={() => save({ kind: "operator", data: operator })}>
        Save business
      </Btn>

      <h3 className="mt-4 font-semibold">AI desk</h3>
      <div className="grid gap-3 md:grid-cols-2">
        <NumOrUndecided label="AI answers a call after this many rings" value={settings.answer_after_rings} onChange={(v) => setSettings({ ...settings, answer_after_rings: v })} />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={settings.answer_outside_office_hours} onChange={(e) => setSettings({ ...settings, answer_outside_office_hours: e.target.checked })} />
          AI answers everything outside office hours
        </label>
        <NumOrUndecided
          label="AI may hold seats for (minutes) until the deposit is paid. Not decided = AI only takes details"
          value={settings.hold_expiry_min}
          onChange={(v) => setSettings({ ...settings, hold_expiry_min: v && v > 0 ? Math.round(v) : null })}
        />
        <TextOrNull
          label="First WhatsApp message after a missed call ({business} = your business name)"
          value={settings.missed_call_message ?? null}
          onChange={(v) => setSettings({ ...settings, missed_call_message: v ?? undefined })}
          placeholder="Empty = “Namaste! Sorry we missed your call. This is {business} on WhatsApp. How can we help you?”"
          area
        />
        <TextOrNull label="Callback promise the AI may give" value={settings.callback_promise} onChange={(v) => setSettings({ ...settings, callback_promise: v })} placeholder="Empty = AI promises no time" />
      </div>
      <div className="mt-2 text-sm">
        Staff who take handovers:{" "}
        {settings.staff.map((s) => (
          <Pill key={s.name}>
            {s.name}{" "}
            <button onClick={() => setSettings({ ...settings, staff: settings.staff.filter((x) => x.name !== s.name) })}>×</button>
          </Pill>
        ))}{" "}
        <input className="rounded-lg border border-river/20 bg-white px-1" placeholder="Name" value={staff} onChange={(e) => setStaff(e.target.value)} />
        <Btn disabled={!staff.trim()} onClick={() => { setSettings({ ...settings, staff: [...settings.staff, { name: staff.trim(), role: null }] }); setStaff(""); }}>
          Add
        </Btn>
      </div>
      <Btn className="mt-2" onClick={() => save({ kind: "settings", data: settings })}>
        Save AI desk settings
      </Btn>

      <h3 className="mt-4 font-semibold">Policies</h3>
      <div className="grid gap-3 md:grid-cols-2">
        {(Object.keys(policies) as (keyof typeof policies)[]).map((k) => (
          <TextOrNull key={k} area label={k.replace(/_/g, " ")} value={policies[k]} onChange={(v) => setPolicies({ ...policies, [k]: v })} />
        ))}
      </div>
      <Btn className="mt-2" onClick={() => save({ kind: "policies", data: policies })}>
        Save policies
      </Btn>
    </Section>
  );
}

function AskTheAI({ operatorId }: { operatorId: string }) {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ reply: string; sources: string[]; flagged: string[] } | null>(null);
  const ask = async () => {
    setBusy(true);
    try {
      setRes(await post("/api/chat", { operatorId, customerId: "preview", preview: true, messages: [{ role: "user", content: q }] }));
    } catch (e) {
      setRes({ reply: `Error: ${e instanceof Error ? e.message : e}`, sources: [], flagged: [] });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Section title="Ask the AI (preview: nothing is saved, no customer sees it)">
      <div className="flex gap-2">
        <input className="flex-1 rounded-lg border border-river/20 bg-white px-2 py-1 text-sm" placeholder="e.g. Can my 13 year old come?" value={q} onChange={(e) => setQ(e.target.value)} />
        <Btn kind="primary" disabled={!q.trim() || busy} onClick={ask}>
          {busy ? "…" : "Ask"}
        </Btn>
      </div>
      {res && (
        <div className="mt-2 rounded bg-glacier p-2 text-sm">
          <p>{res.reply}</p>
          <p className="mt-1 text-xs text-silt">Answered from: {res.sources.length ? res.sources.join(" · ") : "no operator facts"}</p>
          {res.flagged.length > 0 && <p className="text-xs text-danger">Blocked by safety check: {res.flagged.join("; ")}</p>}
        </div>
      )}
    </Section>
  );
}
