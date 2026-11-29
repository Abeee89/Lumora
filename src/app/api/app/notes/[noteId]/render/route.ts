import { isUuid } from "@/kernel/crypto";
import { AppError } from "@/kernel/errors";
import { handleRoute, jsonResponse } from "@/kernel/http";
import * as notes from "@/modules/notes/public";
import { container } from "@/server/container";
import { enforceUserRate, renderNoteQuery, requireIdentity } from "@/server/request-context";

/** NOTE-05 GET /api/app/notes/{noteId}/render (FR-101, ADR-007): sanitized HTML. */
export async function GET(
  request: Request,
  context: { params: Promise<{ noteId: string }> },
): Promise<Response> {
  return handleRoute(async (requestId) => {
    const c = container();
    const identity = await requireIdentity(request, c);
    await enforceUserRate(c, identity, "read");

    const parsed = renderNoteQuery.safeParse(
      Object.fromEntries(new URL(request.url).searchParams),
    );
    if (!parsed.success) {
      throw new AppError("validation_failed", {
        details: {
          fields: parsed.error.issues.map((issue) => ({
            path: issue.path.join(".") || "query",
            rule: issue.code,
          })),
        },
      });
    }

    const { noteId } = await context.params;
    if (!isUuid(noteId)) throw new AppError("not_found");
    const rendered = await notes.renderNote(
      c.database,
      identity.userId,
      noteId,
      parsed.data.allowImages === "true",
    );
    return jsonResponse(200, { html: rendered.html }, requestId, { "cache-control": "no-store" });
  });
}