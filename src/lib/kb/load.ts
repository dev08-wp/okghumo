import fs from "node:fs";
import path from "node:path";
import { OperatorKBSchema, type OperatorKB } from "./types";

const DIR = path.join(process.cwd(), "data", "operators");

/** Loads and validates an operator KB. Throws if the JSON breaks the schema. */
export function loadOperator(operatorId: string): OperatorKB {
  if (!/^[a-z0-9-]+$/.test(operatorId)) throw new Error("bad operator id");
  const raw = JSON.parse(fs.readFileSync(path.join(DIR, `${operatorId}.json`), "utf8"));
  return OperatorKBSchema.parse(raw);
}

export function listOperatorIds(): string[] {
  return fs
    .readdirSync(DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.replace(/\.json$/, ""));
}
