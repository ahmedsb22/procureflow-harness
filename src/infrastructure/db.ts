import fs from "node:fs";
import path from "node:path";
import type { Database } from "@/domain/model";
import { createSeedDb } from "./seed";

/**
 * Local system-of-record adapter.
 *
 * The application layer only depends on the `Database` contract, so swapping
 * this file-backed store for PostgreSQL repositories (or a Temporal activity
 * that loads a snapshot) does not touch domain or agent code.
 */
const DATA_DIR =
  process.env.PROCUREFLOW_DATA_DIR ?? path.join(process.cwd(), ".data");
const DB_FILE = path.join(DATA_DIR, "db.json");

type GlobalWithDb = typeof globalThis & {
  __procureflowDb?: Database;
};

function persist(db: Database): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const temp = `${DB_FILE}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(db, null, 2), "utf8");
  fs.renameSync(temp, DB_FILE);
}

export async function getDb(): Promise<Database> {
  const base = process.env.PROCUREFLOW_API_URL?.trim();
  if (base) {
    try {
      const response = await fetch(`${base.replace(/\/+$/, "")}/api/v1/workspace`, {
        headers: {
          "Content-Type": "application/json",
          ...(process.env.PROCUREFLOW_API_TOKEN
            ? { Authorization: `Bearer ${process.env.PROCUREFLOW_API_TOKEN}` }
            : {}),
        },
        cache: "no-store",
      });
      if (!response.ok) {
        throw new Error(`ProcureFlow API returned ${response.status}`);
      }
      return (await response.json()) as Database;
    } catch (error) {
      throw new Error(
        `ProcureFlow API at ${base} is unavailable. Start it with "uv run uvicorn apps.api.main:app --port 8000" or unset PROCUREFLOW_API_URL to use the local demo store. (${
          error instanceof Error ? error.message : "unknown error"
        })`,
      );
    }
  }

  return readLocalDb();
}

function readLocalDb(): Database {
  const globalStore = globalThis as GlobalWithDb;
  if (globalStore.__procureflowDb) return globalStore.__procureflowDb;

  if (!fs.existsSync(DB_FILE)) {
    const seeded = createSeedDb();
    persist(seeded);
    globalStore.__procureflowDb = seeded;
    return seeded;
  }

  const parsed = JSON.parse(fs.readFileSync(DB_FILE, "utf8")) as Database;
  globalStore.__procureflowDb = parsed;
  return parsed;
}

export function mutate<T>(fn: (db: Database) => T): T {
  const db = readLocalDb();
  const result = fn(db);
  persist(db);
  return result;
}

export function resetDb(): Database {
  const globalStore = globalThis as GlobalWithDb;
  const seeded = createSeedDb();
  persist(seeded);
  globalStore.__procureflowDb = seeded;
  return seeded;
}
