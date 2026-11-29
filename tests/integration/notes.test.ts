import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { exportContributors, purgeHandlers } from "@/kernel/registries";
import {
  call,
  database,
  errorEnvelopeSchema,
  noteListSchema,
  noteSchema,
  parseBody,
  renderedNoteSchema,
  signUpUser,
  subjectSchema,
  topicSchema,
  type NoteListWire,
  type NoteWire,
  type SubjectWire,
  type TestUser,
} from "./support/api";
import { startApiEnvironment, type ApiEnvironment } from "./support/environment";
import { expectHiddenFromOtherUser } from "./support/ownership";

/**
 * MILESTONES M11 acceptance for NOTE-01..NOTE-06 (FR-100..FR-104): the stored markdown is
 * byte-for-byte what the user typed, the 200-character title and 100,000-character body
 * bounds, the subject and topic rules, the optimistic version guard with the full current
 * note on a conflict, the sanitising renderer (ADR-007, NFR-015), the archived-subject
 * hiding and return, the hard delete, and the ownership contract of MODULE-BOUNDARIES 6.
 */
describe("note endpoints", () => {
  let environment: ApiEnvironment;

  beforeAll(async () => {
    environment = await startApiEnvironment();
  }, 240_000);

  afterAll(async () => {
    await database().end();
    await environment?.stop();
  });

  const errorOf = (response: { body: unknown; status: number }) =>
    parseBody(errorEnvelopeSchema, response, "error");

  async function createSubject(user: TestUser, name: string): Promise<SubjectWire> {
    const response = await call("/api/app/subjects", {
      method: "POST",
      cookie: user.cookie,
      headers: { "idempotency-key": crypto.randomUUID() },
      body: { name, color: "teal" },
    });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return parseBody(subjectSchema, response, "POST subject");
  }

  async function createTopic(user: TestUser, subjectId: string, name: string): Promise<string> {
    const response = await call(`/api/app/subjects/${subjectId}/topics`, {
      method: "POST",
      cookie: user.cookie,
      headers: { "idempotency-key": crypto.randomUUID() },
      body: { name },
    });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return parseBody(topicSchema, response, "POST topic").id;
  }

  /** Two subjects, one with a topic, which most cases need. */
  async function study(user: TestUser) {
    const subject = await createSubject(user, "Maths");
    const other = await createSubject(user, "Physics");
    const topic = await createTopic(user, subject.id, "Limits");
    const foreignTopic = await createTopic(user, other.id, "Optics");
    return { subject, other, topic, foreignTopic };
  }

  async function createNote(user: TestUser, body: Record<string, unknown>): Promise<NoteWire> {
    const response = await call("/api/app/notes", {
      method: "POST",
      cookie: user.cookie,
      headers: { "idempotency-key": crypto.randomUUID() },
      body,
    });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return parseBody(noteSchema, response, "POST note");
  }

  const get = async (user: TestUser, id: string) => {
    const response = await call(`/api/app/notes/${id}`, { cookie: user.cookie });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return parseBody(noteSchema, response, "GET note");
  };

  const listOf = async (user: TestUser, query = ""): Promise<NoteListWire> => {
    const response = await call(`/api/app/notes${query}`, { cookie: user.cookie });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return parseBody(noteListSchema, response, "GET notes");
  };

  async function patchNote(
    user: TestUser,
    note: { id: string; version: number },
    body: Record<string, unknown>,
  ) {
    return call(`/api/app/notes/${note.id}`, {
      method: "PATCH",
      cookie: user.cookie,
      headers: { "if-match": `"${note.version}"` },
      body,
    });
  }

  const archiveSubject = async (user: TestUser, subject: SubjectWire) => {
    const response = await call(`/api/app/subjects/${subject.id}/archive`, {
      method: "POST",
      cookie: user.cookie,
      headers: { "if-match": `"${subject.version}"` },
    });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return parseBody(subjectSchema, response, "archive subject");
  };

  const restoreSubject = async (user: TestUser, subject: SubjectWire) => {
    const response = await call(`/api/app/subjects/${subject.id}/restore`, {
      method: "POST",
      cookie: user.cookie,
      headers: { "if-match": `"${subject.version}"` },
    });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return parseBody(subjectSchema, response, "restore subject");
  };

  describe("NOTE-02 create", () => {
    it("stores the markdown exactly and starts at version 1 (AC-FR-100-1)", async () => {
      const user = await signUpUser();
      const { subject, topic } = await study(user);
      const body = `# Limits\n\n${"The limit of a sequence is unique. ".repeat(160)}\n\n<script>alert(1)</script>`;

      const response = await call("/api/app/notes", {
        method: "POST",
        cookie: user.cookie,
        headers: { "idempotency-key": crypto.randomUUID() },
        body: { subjectId: subject.id, topicId: topic, title: "  Limits  ", body },
      });
      expect(response.status, JSON.stringify(response.body)).toBe(201);
      expect(response.headers.get("etag")).toBe('"1"');
      const note = parseBody(noteSchema, response, "POST note");
      expect(response.headers.get("location")).toBe(`/api/app/notes/${note.id}`);
      expect(note).toMatchObject({
        subjectId: subject.id,
        topicId: topic,
        title: "Limits",
        body,
        version: 1,
      });
      expect(note.body.length).toBeGreaterThan(5_000);

      // The stored text is the user's text: a render never rewrites it (NOTE-03).
      expect((await get(user, note.id)).body).toBe(body);
    });

    it("defaults the body to empty and refuses an oversized body before storing (AC-FR-100-4)", async () => {
      const user = await signUpUser();
      const { subject } = await study(user);
      const empty = await createNote(user, { subjectId: subject.id, title: "No body yet" });
      expect(empty.body).toBe("");
      expect(empty.topicId).toBeNull();

      const tooBig = await call("/api/app/notes", {
        method: "POST",
        cookie: user.cookie,
        headers: { "idempotency-key": crypto.randomUUID() },
        body: { subjectId: subject.id, title: "Too big", body: "x".repeat(100_001) },
      });
      expect(tooBig.status).toBe(400);
      expect(errorOf(tooBig)).toMatchObject({
        code: "input_too_large",
        details: { unit: "characters", limit: 100_000, actual: 100_001 },
      });

      const rows = await database().query<{ count: string }>(
        "SELECT count(*)::text AS count FROM notes WHERE user_id = $1",
        [user.userId],
      );
      expect(rows[0]?.count).toBe("1");

      // Exactly the limit is accepted (AC-FR-100-4).
      const atLimit = await createNote(user, {
        subjectId: subject.id,
        title: "At the limit",
        body: "y".repeat(100_000),
      });
      expect(atLimit.body.length).toBe(100_000);
    });

    it("rejects a title outside 1..200 and an unknown subject", async () => {
      const user = await signUpUser();
      const { subject } = await study(user);
      for (const title of ["", "   ", "z".repeat(201)]) {
        const response = await call("/api/app/notes", {
          method: "POST",
          cookie: user.cookie,
          headers: { "idempotency-key": crypto.randomUUID() },
          body: { subjectId: subject.id, title },
        });
        expect(response.status).toBe(400);
        expect(errorOf(response).code).toBe("validation_failed");
      }

      const missing = await call("/api/app/notes", {
        method: "POST",
        cookie: user.cookie,
        headers: { "idempotency-key": crypto.randomUUID() },
        body: { title: "No subject" },
      });
      expect(missing.status).toBe(400);
      expect(errorOf(missing).code).toBe("validation_failed");

      const unknown = await call("/api/app/notes", {
        method: "POST",
        cookie: user.cookie,
        headers: { "idempotency-key": crypto.randomUUID() },
        body: { subjectId: crypto.randomUUID(), title: "Ghost subject" },
      });
      expect(unknown.status).toBe(404);
      expect(errorOf(unknown).code).toBe("not_found");
    });

    it("refuses an archived subject and a topic that belongs to another subject (BR-029)", async () => {
      const user = await signUpUser();
      const { subject, topic, foreignTopic } = await study(user);

      const mismatched = await call("/api/app/notes", {
        method: "POST",
        cookie: user.cookie,
        headers: { "idempotency-key": crypto.randomUUID() },
        body: { subjectId: subject.id, topicId: foreignTopic, title: "Wrong topic" },
      });
      expect(mismatched.status).toBe(400);
      expect(errorOf(mismatched)).toMatchObject({
        code: "validation_failed",
        details: { fields: [{ path: "topicId", rule: "member_of_subject" }] },
      });

      const gone = await archiveSubject(user, subject);
      const archived = await call("/api/app/notes", {
        method: "POST",
        cookie: user.cookie,
        headers: { "idempotency-key": crypto.randomUUID() },
        body: { subjectId: gone.id, topicId: topic, title: "After the archive" },
      });
      expect(archived.status).toBe(409);
      expect(errorOf(archived).code).toBe("subject_archived");
    });

    it("replays an idempotent create and refuses a reused key with a new body (EC-021)", async () => {
      const user = await signUpUser();
      const { subject } = await study(user);
      const key = crypto.randomUUID();
      const body = { subjectId: subject.id, title: "Once", body: "First text" };

      const first = await call("/api/app/notes", {
        method: "POST",
        cookie: user.cookie,
        headers: { "idempotency-key": key },
        body,
      });
      const replay = await call("/api/app/notes", {
        method: "POST",
        cookie: user.cookie,
        headers: { "idempotency-key": key },
        body,
      });
      expect(first.status).toBe(201);
      expect(replay.status).toBe(201);
      expect(replay.headers.get("idempotent-replay")).toBe("true");
      const replayed = parseBody(noteSchema, replay, "POST note replay");
      expect(replayed.id).toBe(parseBody(noteSchema, first, "POST note").id);
      expect(replayed.version).toBe(1);
      expect((await listOf(user)).data).toHaveLength(1);

      const changed = await call("/api/app/notes", {
        method: "POST",
        cookie: user.cookie,
        headers: { "idempotency-key": key },
        body: { ...body, title: "Different" },
      });
      expect(changed.status).toBe(409);
      expect(errorOf(changed).code).toBe("idempotency_key_reused");
    });
  });
  describe("NOTE-01 list", () => {
    it("orders by updatedAt desc, previews 200 characters and moves an edited note first", async () => {
      const user = await signUpUser();
      const { subject } = await study(user);
      const first = await createNote(user, { subjectId: subject.id, title: "First", body: "one" });
      const second = await createNote(user, { subjectId: subject.id, title: "Second", body: "two" });
      const third = await createNote(user, { subjectId: subject.id, title: "Third", body: "three" });

      expect((await listOf(user)).data.map((row) => row.id)).toEqual([third.id, second.id, first.id]);

      const edited = await patchNote(user, first, { body: "p".repeat(300) });
      expect(edited.status).toBe(200);
      const rows = (await listOf(user)).data;
      expect(rows.map((row) => row.id)).toEqual([first.id, third.id, second.id]);
      expect(rows[0]?.bodyPreview).toBe("p".repeat(200));
      expect(rows[0]?.bodyPreview).toHaveLength(200);
      expect(Object.keys(rows[0] ?? {}).sort()).toEqual(
        ["bodyPreview", "createdAt", "id", "subjectId", "title", "topicId", "updatedAt", "version"].sort(),
      );
    });

    it("pages every row exactly once with a pinned timestamp as the tie-break", async () => {
      const user = await signUpUser();
      const { subject } = await study(user);
      const notes = await Promise.all(
        ["a", "b", "c"].map((title) => createNote(user, { subjectId: subject.id, title })),
      );
      // The same instant on every row leaves only the id half of the cursor to break ties.
      await database().query(
        "UPDATE notes SET updated_at = timestamptz '2026-01-01T00:00:00.000000Z' WHERE user_id = $1",
        [user.userId],
      );

      const firstPage = await listOf(user, "?limit=2");
      expect(firstPage.data).toHaveLength(2);
      expect(firstPage.page.hasMore).toBe(true);
      expect(firstPage.page.nextCursor).not.toBeNull();
      const secondPage = await listOf(
        user,
        `?limit=2&cursor=${encodeURIComponent(firstPage.page.nextCursor ?? "")}`,
      );
      expect(secondPage.data).toHaveLength(1);
      expect(secondPage.page).toEqual({ nextCursor: null, hasMore: false });

      const seen = [...firstPage.data, ...secondPage.data].map((row) => row.id);
      expect(new Set(seen).size).toBe(3);
      expect(seen).toEqual([...notes.map((note) => note.id)].sort().reverse());
    });

    it("filters by subject and by topic and checks the pair", async () => {
      const user = await signUpUser();
      const { subject, other, topic, foreignTopic } = await study(user);
      const onTopic = await createNote(user, {
        subjectId: subject.id,
        topicId: topic,
        title: "On limits",
      });
      const freeform = await createNote(user, { subjectId: subject.id, title: "Freeform" });
      const elsewhere = await createNote(user, { subjectId: other.id, title: "Optics" });

      expect((await listOf(user, `?subjectId=${subject.id}`)).data.map((row) => row.id)).toEqual([
        freeform.id,
        onTopic.id,
      ]);
      expect((await listOf(user, `?topicId=${topic}`)).data.map((row) => row.id)).toEqual([onTopic.id]);
      expect((await listOf(user, `?topicId=${foreignTopic}`)).data).toEqual([]);
      expect((await listOf(user, `?subjectId=${other.id}`)).data.map((row) => row.id)).toEqual([
        elsewhere.id,
      ]);

      const mismatch = await call(`/api/app/notes?subjectId=${subject.id}&topicId=${foreignTopic}`, {
        cookie: user.cookie,
      });
      expect(mismatch.status).toBe(400);
      expect(errorOf(mismatch)).toMatchObject({
        code: "validation_failed",
        details: { fields: [{ path: "topicId", rule: "member_of_subject" }] },
      });

      const foreignSubject = await call(`/api/app/notes?subjectId=${crypto.randomUUID()}`, {
        cookie: user.cookie,
      });
      expect(foreignSubject.status).toBe(404);
      expect(errorOf(foreignSubject).code).toBe("not_found");
    });

    it("rejects a page size outside 1..100 and a cursor it did not issue", async () => {
      const user = await signUpUser();
      for (const limit of ["0", "101"]) {
        const response = await call(`/api/app/notes?limit=${limit}`, { cookie: user.cookie });
        expect(response.status, `limit=${limit}`).toBe(400);
        expect(errorOf(response).code).toBe("invalid_page_size");
      }
      for (const limit of ["12.5", "many"]) {
        const response = await call(`/api/app/notes?limit=${limit}`, { cookie: user.cookie });
        expect(response.status, `limit=${limit}`).toBe(400);
        expect(errorOf(response).code).toBe("validation_failed");
      }

      const tampered = Buffer.from("note:2026-01-01").toString("base64url");
      for (const cursor of ["not-a-cursor", tampered]) {
        const response = await call(`/api/app/notes?cursor=${encodeURIComponent(cursor)}`, {
          cookie: user.cookie,
        });
        expect(response.status, cursor).toBe(400);
        expect(errorOf(response).code).toBe("invalid_cursor");
      }
    });

    it("hides the notes of an archived subject and returns them unchanged (FR-104)", async () => {
      const user = await signUpUser();
      const { subject, topic } = await study(user);
      const note = await createNote(user, {
        subjectId: subject.id,
        topicId: topic,
        title: "Kept",
        body: "# Still here",
      });

      const gone = await archiveSubject(user, subject);
      expect((await listOf(user)).data).toEqual([]);
      const hidden = await call(`/api/app/notes/${note.id}`, { cookie: user.cookie });
      expect(hidden.status).toBe(404);
      expect(errorOf(hidden).code).toBe("not_found");

      const back = await restoreSubject(user, gone);
      expect(back.archivedAt).toBeNull();
      const restored = await get(user, note.id);
      expect(restored.body).toBe("# Still here");
      expect(restored.version).toBe(note.version);
      expect((await listOf(user)).data.map((row) => row.title)).toEqual(["Kept"]);
    });
  });

  describe("NOTE-04 edit", () => {
    it("saves the changed fields and bumps the version by exactly one (AC-FR-100-3)", async () => {
      const user = await signUpUser();
      const { subject } = await study(user);
      const note = await createNote(user, { subjectId: subject.id, title: "Draft" });

      const retitled = await patchNote(user, note, { title: "  Final  " });
      expect(retitled.status, JSON.stringify(retitled.body)).toBe(200);
      expect(retitled.headers.get("etag")).toBe('"2"');
      expect(parseBody(noteSchema, retitled, "PATCH title")).toMatchObject({
        title: "Final",
        body: "",
        version: 2,
      });

      const filled = await patchNote(user, { id: note.id, version: 2 }, { body: "The answer." });
      expect(filled.status).toBe(200);
      expect(parseBody(noteSchema, filled, "PATCH body")).toMatchObject({
        title: "Final",
        body: "The answer.",
        version: 3,
      });
    });

    it("answers a stale save with the full current note and never merges (EC-020)", async () => {
      const user = await signUpUser();
      const { subject } = await study(user);
      const note = await createNote(user, {
        subjectId: subject.id,
        title: "Shared",
        body: "Original",
      });

      const otherTab = await patchNote(user, note, { body: "From the other tab" });
      expect(otherTab.status).toBe(200);

      const stale = await patchNote(user, note, { body: "From this tab" });
      expect(stale.status).toBe(409);
      expect(errorOf(stale)).toMatchObject({
        code: "stale_version",
        details: { current: { id: note.id, body: "From the other tab", version: 2 } },
      });
      expect((await get(user, note.id)).body).toBe("From the other tab");

      const retried = await patchNote(user, { id: note.id, version: 2 }, { body: "From this tab" });
      expect(retried.status).toBe(200);
      expect(parseBody(noteSchema, retried, "PATCH retry")).toMatchObject({
        body: "From this tab",
        version: 3,
      });
    });

    it("requires If-Match and at least one field", async () => {
      const user = await signUpUser();
      const { subject } = await study(user);
      const note = await createNote(user, { subjectId: subject.id, title: "Guarded" });

      const unversioned = await call(`/api/app/notes/${note.id}`, {
        method: "PATCH",
        cookie: user.cookie,
        body: { title: "No header" },
      });
      expect(unversioned.status).toBe(400);
      expect(errorOf(unversioned).code).toBe("version_required");

      const empty = await patchNote(user, note, {});
      expect(empty.status).toBe(400);
      expect(errorOf(empty)).toMatchObject({
        code: "validation_failed",
        details: { fields: [{ path: "body", rule: "at_least_one_field" }] },
      });
    });

    it("rejects an oversized body and leaves the stored note untouched (AC-FR-100-4)", async () => {
      const user = await signUpUser();
      const { subject } = await study(user);
      const note = await createNote(user, { subjectId: subject.id, title: "Bounded", body: "Short" });

      const tooBig = await patchNote(user, note, { body: "x".repeat(100_001) });
      expect(tooBig.status).toBe(400);
      expect(errorOf(tooBig)).toMatchObject({
        code: "input_too_large",
        details: { limit: 100_000, actual: 100_001 },
      });
      expect(await get(user, note.id)).toMatchObject({ body: "Short", version: 1 });
    });

    it("moves a note to another subject and clears the old topic", async () => {
      const user = await signUpUser();
      const { subject, other, topic } = await study(user);
      const note = await createNote(user, {
        subjectId: subject.id,
        topicId: topic,
        title: "Travels",
      });

      const moved = await patchNote(user, note, { subjectId: other.id, topicId: null });
      expect(moved.status, JSON.stringify(moved.body)).toBe(200);
      expect(parseBody(noteSchema, moved, "PATCH move")).toMatchObject({
        subjectId: other.id,
        topicId: null,
        version: 2,
      });
    });

    it("refuses edits and deletes while the subject is archived (EC-007)", async () => {
      const user = await signUpUser();
      const { subject } = await study(user);
      const note = await createNote(user, { subjectId: subject.id, title: "Frozen" });
      await archiveSubject(user, subject);

      const edit = await patchNote(user, note, { title: "Thawed" });
      expect(edit.status).toBe(409);
      expect(errorOf(edit).code).toBe("subject_archived");

      const remove = await call(`/api/app/notes/${note.id}`, {
        method: "DELETE",
        cookie: user.cookie,
        headers: { "if-match": `"${note.version}"` },
      });
      expect(remove.status).toBe(409);
      expect(errorOf(remove).code).toBe("subject_archived");
      expect(await database().query("SELECT 1 FROM notes WHERE id = $1", [note.id])).toHaveLength(1);
    });
  });

  describe("NOTE-05 render", () => {
    const hostile = [
      "# Safe",
      "",
      "**bold** and *italic* and `inline`",
      "",
      "<script>alert(1)</script>",
      "",
      '<img src="x" onerror="alert(1)">',
      "",
      '<svg onload="alert(1)"></svg>',
      "",
      '<iframe src="https://example.com"></iframe>',
      "",
      '<div style="color:red">styled</div>',
      "",
      "[bad](javascript:alert(1))",
      "",
      "[data](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)",
      "",
      "![pic](https://example.com/x.png)",
      "",
      "[fine](https://example.com/page)",
    ].join("\n");

    it("neutralises scripts, handlers, frames and hostile URLs (NFR-015)", async () => {
      const user = await signUpUser();
      const { subject } = await study(user);
      const note = await createNote(user, {
        subjectId: subject.id,
        title: "Hostile",
        body: hostile,
      });

      const response = await call(`/api/app/notes/${note.id}/render`, { cookie: user.cookie });
      expect(response.status, JSON.stringify(response.body)).toBe(200);
      const { html } = parseBody(renderedNoteSchema, response, "GET render");

      expect(html).not.toContain("<script");
      expect(html).not.toContain("<iframe");
      expect(html).not.toContain("<svg");
      expect(html).not.toMatch(/\son\w+=/);
      expect(html).not.toContain("javascript:");
      expect(html).not.toContain("data:text/html");
      expect(html).not.toContain("style=");
      expect(html).toContain("<h1>Safe</h1>");
      expect(html).toContain("<strong>bold</strong>");
      expect(html).toContain("<em>italic</em>");
      expect(html).toContain("<code>inline</code>");
      expect(html).toContain("blocked for safety");
      expect(html).toContain('href="https://example.com/page"');

      // The stored note still holds the markdown the user typed (NOTE-03).
      expect((await get(user, note.id)).body).toBe(hostile);
    });

    it("keeps images out unless allowImages=true", async () => {
      const user = await signUpUser();
      const { subject } = await study(user);
      const note = await createNote(user, {
        subjectId: subject.id,
        title: "Picture",
        body: "![pic](https://example.com/x.png)",
      });

      const off = await call(`/api/app/notes/${note.id}/render?allowImages=false`, {
        cookie: user.cookie,
      });
      expect(off.status).toBe(200);
      expect(parseBody(renderedNoteSchema, off, "render off").html).not.toContain("<img");

      const on = await call(`/api/app/notes/${note.id}/render?allowImages=true`, {
        cookie: user.cookie,
      });
      expect(on.status).toBe(200);
      const html = parseBody(renderedNoteSchema, on, "render on").html;
      expect(html).toContain("<img");
      expect(html).toContain('src="https://example.com/x.png"');

      const bad = await call(`/api/app/notes/${note.id}/render?allowImages=yes`, {
        cookie: user.cookie,
      });
      expect(bad.status).toBe(400);
      expect(errorOf(bad).code).toBe("validation_failed");
    });

    it("answers 404 for a note whose subject is archived", async () => {
      const user = await signUpUser();
      const { subject } = await study(user);
      const note = await createNote(user, { subjectId: subject.id, title: "Hidden render" });
      await archiveSubject(user, subject);

      const response = await call(`/api/app/notes/${note.id}/render`, { cookie: user.cookie });
      expect(response.status).toBe(404);
      expect(errorOf(response).code).toBe("not_found");
    });
  });

  describe("NOTE-06 delete", () => {
    it("deletes with the matching version and a retry finds nothing (AC-FR-104-1)", async () => {
      const user = await signUpUser();
      const { subject } = await study(user);
      const note = await createNote(user, { subjectId: subject.id, title: "Throwaway" });

      const deleted = await call(`/api/app/notes/${note.id}`, {
        method: "DELETE",
        cookie: user.cookie,
        headers: { "if-match": `"${note.version}"` },
      });
      expect(deleted.status, JSON.stringify(deleted.body)).toBe(204);
      expect(await database().query("SELECT 1 FROM notes WHERE id = $1", [note.id])).toEqual([]);

      const again = await call(`/api/app/notes/${note.id}`, {
        method: "DELETE",
        cookie: user.cookie,
        headers: { "if-match": `"${note.version}"` },
      });
      expect(again.status).toBe(404);
      expect(errorOf(again).code).toBe("not_found");
    });

    it("requires If-Match and refuses a stale version (EC-020)", async () => {
      const user = await signUpUser();
      const { subject } = await study(user);
      const note = await createNote(user, { subjectId: subject.id, title: "Guarded delete" });

      const unversioned = await call(`/api/app/notes/${note.id}`, {
        method: "DELETE",
        cookie: user.cookie,
      });
      expect(unversioned.status).toBe(400);
      expect(errorOf(unversioned).code).toBe("version_required");

      const stale = await call(`/api/app/notes/${note.id}`, {
        method: "DELETE",
        cookie: user.cookie,
        headers: { "if-match": `"${note.version + 4}"` },
      });
      expect(stale.status).toBe(409);
      expect(errorOf(stale).code).toBe("stale_version");
      expect(await database().query("SELECT 1 FROM notes WHERE id = $1", [note.id])).toHaveLength(1);
    });
  });

  describe("ownership contract", () => {
    it("hides another user's note from every endpoint", async () => {
      const owner = await signUpUser();
      const actor = await signUpUser();
      const { subject } = await study(owner);
      const note = await createNote(owner, { subjectId: subject.id, title: "Private" });

      await expectHiddenFromOtherUser(actor, {
        label: "GET foreign note",
        method: "GET",
        path: `/api/app/notes/${note.id}`,
      });
      await expectHiddenFromOtherUser(actor, {
        label: "PATCH foreign note",
        method: "PATCH",
        path: `/api/app/notes/${note.id}`,
        body: { title: "Mine now" },
        headers: { "if-match": `"${note.version}"` },
      });
      await expectHiddenFromOtherUser(actor, {
        label: "DELETE foreign note",
        method: "DELETE",
        path: `/api/app/notes/${note.id}`,
        headers: { "if-match": `"${note.version}"` },
      });
      await expectHiddenFromOtherUser(actor, {
        label: "GET foreign render",
        method: "GET",
        path: `/api/app/notes/${note.id}/render`,
      });

      // The list never mixes owners either.
      expect((await listOf(actor)).data).toEqual([]);
      const foreignFilter = await call(`/api/app/notes?subjectId=${subject.id}`, {
        cookie: actor.cookie,
      });
      expect(foreignFilter.status).toBe(404);
      expect(errorOf(foreignFilter).code).toBe("not_found");
    });
  });

  describe("registry", () => {
    it("purges before the subjects and topics it depends on, and exports its section", async () => {
      const user = await signUpUser();
      const { subject, topic } = await study(user);
      expect(purgeHandlers.keys()).toContain("notes");
      expect(exportContributors.keys()).toContain("notes");

      const registered = purgeHandlers.keys();
      expect(registered.indexOf("notes")).toBeLessThan(registered.indexOf("topics"));
      expect(registered.indexOf("notes")).toBeLessThan(registered.indexOf("subjects"));

      const note = await createNote(user, {
        subjectId: subject.id,
        topicId: topic,
        title: "Purge me",
        body: "Text",
      });
      const purge = purgeHandlers.entries().find(([key]) => key === "notes")?.[1];
      expect(await purge?.(user.userId)).toBe(1);
      expect(await database().query("SELECT 1 FROM notes WHERE id = $1", [note.id])).toEqual([]);

      await createNote(user, { subjectId: subject.id, title: "Export me", body: "Kept" });
      const contributor = exportContributors.entries().find(([key]) => key === "notes")?.[1];
      const section = (await contributor?.(user.userId)) as { section: string; rows: unknown[] };
      expect(section.section).toBe("notes");
      expect(section.rows).toHaveLength(1);
      expect(section.rows[0]).toMatchObject({ title: "Export me", body: "Kept", version: 1 });
    });
  });

});
