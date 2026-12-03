import { createHash } from "node:crypto";

/** Deterministic JSON serialisation: sorted keys, recursively. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "null";
  }
  if (Array.isArray(value)) {
    return `[${value.map((entry) => canonicalJson(entry)).join(",")}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys
    .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
    .join(",")}}`;
}

export function sha256(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

export function hashPayload(value: unknown): string {
  return sha256(canonicalJson(value));
}

export const GENESIS_HASH = "0".repeat(64);

export function shortHash(hash: string, length = 10): string {
  return hash.slice(0, length);
}
