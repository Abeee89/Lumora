import { AppError } from "@/kernel/errors";
import { assertSameOrigin, handleRoute, jsonResponse, readJson } from "@/kernel/http";
import { runIdempotent } from "@/kernel/idempotency";
import * as notes from "@/modules/notes/public";
import { container } from "@/server/container";
import {
  createNoteSchema,
  enforceUserRate,
  noteListQuery,
  requiredIdempotencyKey,
  requireIdentity,
} from "@/server/request-context";

/** NOTE-01 GET /api/app/notes (FR-100). `updatedAt` desc, then `id` desc. */
export async function GET(request: Request): Promise<Response> {
  return handleRoute(async (requestId) => {
    const c = container();
    const identity = await requireIdentity(request, c);
    await enforceUserRate(c, identity, "read");

    const parsed = noteListQuery.safeParse(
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

    const page = await notes.listNotes(c.database, identity.userId, parsed.data);
    return jsonResponse(
      200,
      { data: page.data, page: { nextCursor: page.nextCursor, hasMore: page.hasMore } },
      requestId,
      { "cache-control": "no-store" },
    );
  });
}

/** NOTE-02 POST /api/app/notes (FR-100). `Idempotency-Key` required (EC-021). */
export async function POST(request: Request): Promise<Response> {
  return handleRoute(async (requestId) => {
    const c = container();
    assertSameOrigin(request, c.appOrigin);
    const identity = await requireIdentity(request, c);
    await enforceUserRate(c, identity, "write");

    const key = requiredIdempotencyKey(request);
    const input = await readJson(request, createNoteSchema);

    const result = await runIdempotent({
      database: c.database,
      store: c.idempotency,
      userId: identity.userId,
      scope: "note.create",
      key,
      payload: { method: "POST", path: "/api/app/notes", body: input },
      run: async (tx) => {
        const created = await notes.createNote(tx, identity.userId, input);
        return { status: 201, body: created };
      },
    });

    const headers: Record<string, string> = {
      etag: `"${result.body.version}"`,
      location: `/api/app/notes/${result.body.id}`,
    };
    if (result.replayed) headers["idempotent-replay"] = "true";
    return jsonResponse(result.status, result.body, requestId, headers);
  });
}