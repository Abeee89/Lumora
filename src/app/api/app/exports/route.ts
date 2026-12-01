import { AppError } from "@/kernel/errors";
import { assertSameOrigin, handleRoute, jsonResponse, readJson } from "@/kernel/http";
import { runIdempotent } from "@/kernel/idempotency";
import * as profile from "@/modules/profile/public";
import { container } from "@/server/container";
import {
  createDataExportSchema,
  enforceUserRate,
  requiredIdempotencyKey,
  requireIdentity,
} from "@/server/request-context";

/** PROF-06 GET /api/app/exports (FR-132): the caller's last 5 exports, newest first. */
export async function GET(request: Request): Promise<Response> {
  return handleRoute(async (requestId) => {
    const c = container();
    const identity = await requireIdentity(request, c);
    await enforceUserRate(c, identity, "read");
    const data = await profile.listExports(c.database, identity.userId);
    return jsonResponse(200, { data }, requestId);
  });
}

/**
 * PROF-05 POST /api/app/exports (FR-130..132, AC-FR-132-2).
 *
 * The request inserts a `running` row and enqueues generation in the same transaction,
 * so the status resource exists exactly when the job does. The quota is business, not a
 * rate: one running export and five per rolling 24 hours (module `exportQuota`).
 */
export async function POST(request: Request): Promise<Response> {
  return handleRoute(async (requestId) => {
    const c = container();
    assertSameOrigin(request, c.appOrigin);
    const identity = await requireIdentity(request, c);
    await enforceUserRate(c, identity, "heavy");

    const key = requiredIdempotencyKey(request);
    const input = await readJson(request, createDataExportSchema);

    const result = await runIdempotent({
      database: c.database,
      store: c.idempotency,
      userId: identity.userId,
      scope: "export.create",
      key,
      retentionDays: 7,
      payload: { method: "POST", path: "/api/app/exports", body: input },
      run: async (tx) => {
        const created = await profile.requestExport(
          tx,
          identity.userId,
          { format: input.format },
          new Date(),
        );
        return { status: 202, body: created };
      },
    });

    if (result.status < 200 || result.status >= 300) {
      throw new AppError("internal_error", { cause: new Error("export stored non-2xx") });
    }
    const headers: Record<string, string> = {
      // `file_key` is internal; Location points at the status resource (PROF-07).
      location: `/api/app/exports/${result.body.id}`,
    };
    if (result.replayed) headers["idempotent-replay"] = "true";
    return jsonResponse(result.status, result.body, requestId, headers);
  });
}