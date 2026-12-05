import fs from "node:fs";
import path from "node:path";
import { OperatorKBSchema, type OperatorKB } from "./types";
import { findConflicts, type Conflict } from "./conflicts";

const DIR = () => process.env.KB_DIR ?? path.join(process.cwd(), "data", "operators");
const fileFor = (operatorId: string) => {
  if (!/^[a-z0-9-]+$/.test(operatorId)) throw new Error("bad operator id");
  return path.join(DIR(), `${operatorId}.json`);
};

/** Loads and validates an operator KB. Throws if the JSON breaks the schema. */
export function loadOperator(operatorId: string): OperatorKB {
  return OperatorKBSchema.parse(JSON.parse(fs.readFileSync(fileFor(operatorId), "utf8")));
}

export function listOperators(): { id: string; name: string }[] {
  return fs
    .readdirSync(DIR())
    .filter((f) => f.endsWith(".json"))
    .map((f) => {
      const kb = loadOperator(f.replace(/\.json$/, ""));
      return { id: kb.operator.id, name: kb.operator.name };
    });
}

/**
 * Saves a KB only if it passes the schema AND has no conflicts.
 * A conflict blocks the save: the owner must pick one value (docs/PRODUCT.md §2).
 * TODO(friend): in prod this lives in the DB, not a git-tracked file.
 */
export function saveOperator(kb: OperatorKB): { ok: true } | { ok: false; conflicts: Conflict[] } {
  const parsed = OperatorKBSchema.parse(kb);
  const conflicts = findConflicts(parsed);
  if (conflicts.length) return { ok: false, conflicts };
  fs.writeFileSync(fileFor(parsed.operator.id), JSON.stringify(parsed, null, 2) + "\n");
  return { ok: true };
}
