import { isUuid } from "@/kernel/crypto";
import { AppError } from "@/kernel/errors";
import {
  assertSameOrigin,
  handleRoute,
  jsonResponse,
  noContentResponse,
  readJson,
} from "@/kernel/http";
import * as notes from "@/modules/notes/public";
import { container } from "@/server/container";
import {
  enforceUserRate,
  ifMatchVersion,
  requireIdentity,
  updateNoteSchema,
} from "@/server/request-context";

async function noteIdOf(context: { params: Promise<{ noteId: string }> }): Promise<string> {
  const { noteId } = await context.params;
  if (!isUuid(noteId)) throw new AppError("not_found");
  return noteId;
}

/** NOTE-03 GET /api/app/notes/{noteId} (FR-100, FR-103): raw Markdown plus `ETag`. */
export async function GET(
  request: Request,
  context: { params: Promise<{ noteId: string }> },
): Promise<Response> {
  return handleRoute(async (requestId) => {
    const c = container();
    const identity = await requireIdentity(request, c);
    await enforceUserRate(c, identity, "read");

    const note = await notes.getNote(c.database, identity.userId, await noteIdOf(context));
    return jsonResponse(200, note, requestId, { etag: `"${note.version}"` });
  });
}

/** NOTE-04 PATCH /api/app/notes/{noteId} (FR-102, FR-103). `If-Match` required. */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ noteId: string }> },
): Promise<Response> {
  return handleRoute(async (requestId) => {
    const c = container();
    assertSameOrigin(request, c.appOrigin);
    const identity = await requireIdentity(request, c);
    await enforceUserRate(c, identity, "write");

    const noteId = await noteIdOf(context);
    const input = await readJson(request, updateNoteSchema);
    // An explicit null drops the topic, so presence decides, not truthiness.
    const patch: notes.UpdateNoteInput = {};
    if (input.subjectId !== undefined) patch.subjectId = input.subjectId;
    if (input.topicId !== undefined) patch.topicId = input.topicId;
    if (input.title !== undefined) patch.title = input.title;
    if (input.body !== undefined) patch.body = input.body;

    const note = await notes.editNote(c.database, identity.userId, noteId, ifMatchVersion(request), patch);
    return jsonResponse(200, note, requestId, { etag: `"${note.version}"` });
  });
}

/** NOTE-06 DELETE /api/app/notes/{noteId} (FR-104). A retry after success is 404. */
export async function DELETE(
  request: Request,
  context: { params: Promise<{ noteId: string }> },
): Promise<Response> {
  return handleRoute(async (requestId) => {
    const c = container();
    assertSameOrigin(request, c.appOrigin);
    const identity = await requireIdentity(request, c);
    await enforceUserRate(c, identity, "write");

    await notes.deleteNote(
      c.database,
      identity.userId,
      await noteIdOf(context),
      ifMatchVersion(request),
    );
    return noContentResponse(requestId);
  });
}