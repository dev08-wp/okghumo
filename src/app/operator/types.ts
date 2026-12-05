// Client-side aliases for KB types (type-only, safe to import in "use client" files).
import type { z } from "zod";
import type { SettingsSchema } from "@/lib/kb/types";
export type { Activity, Offer, OperatorKB, Slot } from "@/lib/kb/types";
export type Settings = z.infer<typeof SettingsSchema>;
