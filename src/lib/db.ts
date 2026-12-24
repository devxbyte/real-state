import "server-only";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { UNITS, type Unit, type UnitStatus } from "@/data/tower";

export interface Enquiry {
  id: number;
  name: string;
  phone: string;
  email: string;
  unit: string;
  message: string;
  created_at: string;
}

const store = globalThis as unknown as { homesDb?: DatabaseSync };

function db() {
  if (store.homesDb) return store.homesDb;
  // Vercel only allows writes to its temporary folder, which is emptied whenever an instance restarts.
  const dir = process.env.VERCEL ? join(tmpdir(), "savan") : join(process.cwd(), ".data");
  mkdirSync(dir, { recursive: true });
  const d = new DatabaseSync(join(dir, "homes.db"));
  d.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS unit_status (unit TEXT PRIMARY KEY, status TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS enquiries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT NOT NULL DEFAULT '',
      unit TEXT NOT NULL DEFAULT '', message TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  return (store.homesDb = d);
}

/** Price list from code, with any status the sales team has changed laid over it. */
export function getUnits(): Unit[] {
  const rows = db().prepare("SELECT unit, status FROM unit_status").all() as { unit: string; status: UnitStatus }[];
  const changed = new Map(rows.map((r) => [r.unit, r.status]));
  return UNITS.map((u) => ({ ...u, status: changed.get(u.id) ?? u.status }));
}
export function setUnitStatus(unit: string, status: UnitStatus) {
  db().prepare("INSERT INTO unit_status (unit, status) VALUES (?, ?) ON CONFLICT (unit) DO UPDATE SET status = excluded.status").run(unit, status);
}
export function addEnquiry(e: Omit<Enquiry, "id" | "created_at">) {
  db().prepare("INSERT INTO enquiries (name, phone, email, unit, message) VALUES (?, ?, ?, ?, ?)").run(e.name, e.phone, e.email, e.unit, e.message);
}
export function getEnquiries() {
  return (db().prepare("SELECT * FROM enquiries ORDER BY id DESC LIMIT 500").all() as unknown as Enquiry[]).map((e) => ({ ...e }));
}
