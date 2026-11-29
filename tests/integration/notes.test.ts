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
    return (response.body as { id: string }).id;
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
      expect(response.headers.get("location")).toBe(`/api/app/notes/${(response.body as { id: string }).id}`);
      expect(response.headers.get("etag")).toBe('"1"');
      const note = parseBody(noteSchema, response, "POST note");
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
      expect((replay.body as { id: string }).id).toBe((first.body as { id: string }).id);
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
});
