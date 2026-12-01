import { inflateRawSync } from "node:zlib";

import { describe, expect, it } from "vitest";

import type { Queryable } from "@/kernel/db";
import type { AppError } from "@/kernel/errors";
import { exportContributors } from "@/kernel/registries";
import {
  buildCsv,
  buildJson,
  buildZip,
  escapeCsvCell,
  purgeExports,
  requestAccountDeletion,
  runExportGeneration,
  type ExportFileStore,
} from "@/modules/profile/public";

/**
 * MILESTONES M14 unit proof: the CSV safety rule (FR-130, API-SECURITY section 5), the
 * ZIP container (PROF-08), the JSON shape, and the PROF-04 proof rules. The route and
 * database walks live in tests/integration/profile-data.test.ts.
 */

describe("export builders", () => {
  it("prefixes a formula-leading cell and quotes cells with separators", () => {
    expect(escapeCsvCell("=1+1")).toBe("'=1+1");
    expect(escapeCsvCell("+SUM(A1)")).toBe("'+SUM(A1)");
    expect(escapeCsvCell("-2")).toBe("'-2");
    expect(escapeCsvCell("@user")).toBe("'@user");
    expect(escapeCsvCell("plain")).toBe("plain");
    expect(escapeCsvCell('say "hi", ok')).toBe('"say ""hi"", ok"');
    expect(escapeCsvCell("two\nlines")).toBe('"two\nlines"');
    expect(escapeCsvCell(null)).toBe("");
    expect(escapeCsvCell(undefined)).toBe("");
  });

  it("writes the union of keys as the header so no row loses a column", () => {
    const csv = buildCsv("todos", [
      { id: "a", title: "Read" },
      { id: "b", title: "Write", dueDate: "2026-12-01" },
    ]);
    expect(csv).toBe("id,title,dueDate\na,Read,\nb,Write,2026-12-01\n");
  });

  it("builds a ZIP whose entry inflates back to the CSV text", () => {
    const files = [
      { name: "subjects.csv", content: "id,name\n1,Physics\n" },
      { name: "notes.csv", content: "id,title\n1,=formula\n" },
    ];
    const zip = buildZip(files);
    expect(zip[0]).toBe(0x50);
    expect(zip[1]).toBe(0x4b);

    expect(zipNames(zip)).toEqual(["subjects.csv", "notes.csv"]);
    expect(inflateEntry(zip, "subjects.csv")).toBe(files[0]?.content);
    expect(inflateEntry(zip, "notes.csv")).toBe(files[1]?.content);
  });

  it("keeps every section under its manifest key in JSON", () => {
    const json = buildJson([
      { section: "profile", rows: [{ email: "a@b.c" }] },
      { section: "subjects", rows: [] },
    ]);
    expect(JSON.parse(json)).toEqual({
      profile: [{ email: "a@b.c" }],
      subjects: [],
    });
  });
});

/** Minimal central-directory reader: names in order, matching `buildZip`. */
function zipNames(zip: Uint8Array): string[] {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const names: string[] = [];
  for (let offset = 0; offset + 4 <= zip.length; ) {
    const signature = view.getUint32(offset, true);
    if (signature === 0x02014b50) {
      const nameLength = view.getUint16(offset + 28, true);
      names.push(new TextDecoder().decode(zip.subarray(offset + 46, offset + 46 + nameLength)));
      offset += 46 + nameLength + view.getUint16(offset + 30, true) + view.getUint16(offset + 32, true);
      continue;
    }
    if (signature === 0x04034b50) {
      const nameLength = view.getUint16(offset + 26, true);
      const extraLength = view.getUint16(offset + 28, true);
      const compressedLength = view.getUint32(offset + 18, true);
      offset += 30 + nameLength + extraLength + compressedLength;
      continue;
    }
    break;
  }
  return names;
}

/** Reads one entry by walking local headers, then inflates it with the same codec. */
function inflateEntry(zip: Uint8Array, name: string): string {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  for (let offset = 0; offset + 30 <= zip.length; ) {
    if (view.getUint32(offset, true) !== 0x04034b50) break;
    const compressedLength = view.getUint32(offset + 18, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const entryName = new TextDecoder().decode(zip.subarray(offset + 30, offset + 30 + nameLength));
    const start = offset + 30 + nameLength + extraLength;
    if (entryName === name) {
      return inflateRawSync(zip.subarray(start, start + compressedLength)).toString("utf8");
    }
    offset = start + compressedLength;
  }
  throw new Error(`missing zip entry ${name}`);
}

describe("PROF-04 proof rules", () => {
  interface AccountRow {
    provider: string;
    password_hash: string | null;
    provider_account_id: string;
  }

  function fakeDatabase(accounts: AccountRow[]): Queryable {
    return {
      async query<Row>(text: string) {
        if (text.includes("FROM auth_accounts")) return accounts as Row[];
        if (text.includes("RETURNING id::text AS id")) return [{ id: "outbox-1" }] as Row[];
        return [] as Row[];
      },
    };
  }

  const now = new Date("2026-12-01T10:00:00.000Z");
  const credentialAccount: AccountRow[] = [
    { provider: "credential", password_hash: "hash", provider_account_id: "a@b.c" },
  ];
  const googleAccount: AccountRow[] = [
    { provider: "google", password_hash: null, provider_account_id: "google-sub-1" },
  ];

  const verifyPassword = async (password: string, stored: string) => stored === "hash" && password === "secret";

  it("rejects a wrong confirmation and a wrong password without changing anything", async () => {
    await expect(
      requestAccountDeletion(fakeDatabase(credentialAccount), "u1", { confirmation: "delete", password: "secret" }, now, {
        verifyPassword,
      }),
    ).rejects.toMatchObject({ code: "validation_failed" } satisfies Partial<AppError>);

    await expect(
      requestAccountDeletion(fakeDatabase(credentialAccount), "u1", { confirmation: "DELETE", password: "wrong" }, now, {
        verifyPassword,
      }),
    ).rejects.toMatchObject({ code: "invalid_credentials" } satisfies Partial<AppError>);
  });

  it("requires exactly one proof", async () => {
    await expect(
      requestAccountDeletion(fakeDatabase(credentialAccount), "u1", { confirmation: "DELETE" }, now, {
        verifyPassword,
      }),
    ).rejects.toMatchObject({ code: "validation_failed" } satisfies Partial<AppError>);

    await expect(
      requestAccountDeletion(
        fakeDatabase(credentialAccount),
        "u1",
        { confirmation: "DELETE", password: "secret", reauthToken: "token" },
        now,
        { verifyPassword },
      ),
    ).rejects.toMatchObject({ code: "validation_failed" } satisfies Partial<AppError>);
  });

  it("binds a Google reauth subject to the stored link", async () => {
    await expect(
      requestAccountDeletion(fakeDatabase(googleAccount), "u1", { confirmation: "DELETE", reauthToken: "t" }, now, {
        verifyPassword,
        verifiedReauthSubject: "someone-else",
      }),
    ).rejects.toMatchObject({ code: "invalid_credentials" } satisfies Partial<AppError>);

    await expect(
      requestAccountDeletion(fakeDatabase(googleAccount), "u1", { confirmation: "DELETE", reauthToken: "t" }, now, {
        verifyPassword,
        verifiedReauthSubject: "google-sub-1",
      }),
    ).resolves.toBe(now.toISOString());
  });

  it("refuses a password proof on a Google-only account", async () => {
    await expect(
      requestAccountDeletion(fakeDatabase(googleAccount), "u1", { confirmation: "DELETE", password: "secret" }, now, {
        verifyPassword,
      }),
    ).rejects.toMatchObject({ code: "invalid_credentials" } satisfies Partial<AppError>);
  });
});

describe("export purge", () => {
  it("removes each file and its rows", async () => {
    const removed: string[] = [];
    const store: ExportFileStore = {
      async write() {
        throw new Error("unused");
      },
      async read() {
        throw new Error("unused");
      },
      async remove(key) {
        removed.push(key);
      },
    };
    const database: Queryable = {
      async query<Row>(text: string) {
        if (text.startsWith("SELECT file_key")) {
          return [{ file_key: "a.zip" }, { file_key: null }, { file_key: "b.json" }] as Row[];
        }
        if (text.startsWith("DELETE FROM data_exports")) {
          return [{ id: "1" }, { id: "2" }, { id: "3" }] as Row[];
        }
        return [] as Row[];
      },
    };

    await expect(purgeExports(database, store, "u1")).resolves.toBe(3);
    expect(removed).toEqual(["a.zip", "b.json"]);
  });
});

describe("export generation", () => {
  it("fails the row instead of writing an empty archive when no contributor is registered", async () => {
    // The worker used to reach this module with an empty registry and wrote a 22-byte
    // ZIP that it marked completed; the guard makes that a failure (AC-FR-132-3).
    expect(exportContributors.keys()).toEqual([]);
    const statements: string[] = [];
    let wrote = false;
    const database: Queryable = {
      async query<Row>(text: string) {
        if (text.includes("FROM data_exports")) {
          return [{ user_id: "u1", status: "running", format: "csv", file_bytes: null }] as Row[];
        }
        statements.push(text);
        return [] as Row[];
      },
    };
    const store: ExportFileStore = {
      async write() {
        wrote = true;
      },
      async read() {
        throw new Error("unused");
      },
      async remove() {
        throw new Error("unused");
      },
    };

    await expect(
      runExportGeneration(database, "e1", "u1", store, new Date("2026-12-01T10:00:00.000Z")),
    ).rejects.toMatchObject({ code: "internal_error" } satisfies Partial<AppError>);
    expect(wrote).toBe(false);
    expect(statements.some((text) => text.includes("status = 'failed'"))).toBe(true);
  });
});