import fs from "node:fs";
import path from "node:path";
import { OperatorKBSchema, type OperatorKB } from "./types";
import { findConflicts, type Conflict } from "./conflicts";
import { getJSON, setJSON, storageKind } from "../storage";
import { SEEDS } from "./seeds";

/**
 * Operator knowledge base.
 * - Seed: data/operators/<id>.json in the repo (reviewed in git).
 * - Local dev: the listing form writes straight back to that repo file, so the team can commit it.
 * - Deployed (Redis or /tmp): edits are stored under kb:<id>; the repo file is the starting point.
 */
const DIR = () => process.env.KB_DIR ?? path.join(process.cwd(), "data", "operators");
const checkId = (id: string) => {
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error("bad operator id");
  return id;
};
const repoFile = (id: string) => path.join(DIR(), `${checkId(id)}.json`);
const editsKey = (id: string) => `kb-${checkId(id)}`;

function readRepo(id: string): unknown {
  // Static demo: the listings are bundled into the page.
  if (storageKind() === "browser") {
    if (!SEEDS[checkId(id)]) throw new Error(`unknown operator ${id}`);
    return structuredClone(SEEDS[id]);
  }
  return JSON.parse(fs.readFileSync(repoFile(id), "utf8"));
}

/** Loads and validates an operator KB. Throws if it doesn't exist or breaks the schema. */
export async function loadOperator(operatorId: string): Promise<OperatorKB> {
  if (storageKind() !== "file") {
    const edited = await getJSON<unknown>(editsKey(operatorId));
    if (edited) return OperatorKBSchema.parse(edited);
  }
  return OperatorKBSchema.parse(readRepo(operatorId));
}

export async function listOperators(): Promise<{ id: string; name: string }[]> {
  const ids = storageKind() === "browser" ? Object.keys(SEEDS) : fs
    .readdirSync(DIR())
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.replace(/\.json$/, ""));
  const out = [];
  for (const id of ids) {
    const kb = await loadOperator(id);
    out.push({ id: kb.operator.id, name: kb.operator.name });
  }
  return out;
}

/**
 * Saves a KB only if it passes the schema AND has no conflicts.
 * A conflict blocks the save: the owner must pick one value (docs/PRODUCT.md §2).
 */
export async function saveOperator(kb: OperatorKB): Promise<{ ok: true } | { ok: false; conflicts: Conflict[] }> {
  const parsed = OperatorKBSchema.parse(kb);
  const conflicts = findConflicts(parsed);
  if (conflicts.length) return { ok: false, conflicts };
  if (storageKind() === "file") fs.writeFileSync(repoFile(parsed.operator.id), JSON.stringify(parsed, null, 2) + "\n");
  else await setJSON(editsKey(parsed.operator.id), parsed);
  return { ok: true };
}
