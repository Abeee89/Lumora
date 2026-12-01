import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import type { Database } from "@/kernel/db";
import { purgeHandlers } from "@/kernel/registries";
import { registerContributions } from "@/server/container";

/**
 * NFR-031 guard: every table that owns user rows must be purged when the account is
 * deleted. The registration is driven by the composition root, so this reads the
 * migrations and checks each user-owned table against a registered purge handler.
 */

const MIGRATIONS = join(process.cwd(), "db", "migrations");

/** Every table that holds a `user_id`, and the handler that empties it. */
const OWNERS: Readonly<Record<string, string>> = {
  users: "auth",
  auth_accounts: "auth",
  auth_sessions: "auth",
  auth_verifications: "auth",
  auth_audit_events: "auth",
  user_profiles: "profile",
  data_exports: "exports",
  subjects: "subjects",
  topics: "topics",
  exams: "exams",
  exam_topics: "exams",
  plan_entries: "plans",
  study_sessions: "sessions",
  study_session_days: "sessions",
  timer_runs: "timer",
  timer_run_segments: "timer",
  timer_settings: "timer",
  daily_goal_history: "goals",
  subject_goals: "goals",
  todos: "tasks",
  notes: "notes",
};

/**
 * Tables with a `user_id` that no handler touches, each with the reason it is still
 * correct: a retained audit row, or rows with no state outside the database that the
 * `users` cascade already removes.
 */
const UNHANDLED: Readonly<Record<string, string>> = {
  account_deletion_log: "retained: the deletion audit row, and it has no FK",
  idempotency_keys: "cascade only: no out-of-database state",
};

/**
 * Tables that own user rows: those with a `user_id` column, plus the child tables whose
 * rows are reachable only through their parent.
 */
function tablesWithUserRows(): string[] {
  const childTables = new Set(["study_session_days", "exam_topics", "timer_run_segments"]);
  const tables: string[] = [];
  for (const name of readdirSync(MIGRATIONS).filter((entry) => entry.endsWith(".sql"))) {
    const sql = readFileSync(join(MIGRATIONS, name), "utf8");
    for (const match of sql.matchAll(/CREATE TABLE (?:IF NOT EXISTS )?(\w+) \(([\s\S]*?)\n\);/g)) {
      const table = match[1] ?? "";
      if (/\buser_id\b/.test(match[2] ?? "") || childTables.has(table)) tables.push(table);
    }
  }
  return tables;
}

describe("purge coverage (NFR-031)", () => {
  it("registers a purge handler for every table that owns user rows", () => {
    // The handler closures capture the database but are never invoked here.
    const database = {} as Database;
    registerContributions(database);

    const registered = purgeHandlers.keys();
    const unowned = tablesWithUserRows()
      .filter((table) => UNHANDLED[table] === undefined)
      .filter((table) => OWNERS[table] === undefined);
    expect(unowned).toEqual([]);

    for (const [table, key] of Object.entries(OWNERS)) {
      expect(registered, `${table} expects a "${key}" handler`).toContain(key);
    }
  });

  it("names every registered handler in the ownership map, so none is dead", () => {
    const database = {} as Database;
    registerContributions(database);

    const declared = new Set(Object.values(OWNERS));
    expect(purgeHandlers.keys().filter((key) => !declared.has(key))).toEqual([]);
  });
});