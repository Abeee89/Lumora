import { isUuid } from "@/kernel/crypto";
import { AppError } from "@/kernel/errors";
import { handleRoute, jsonResponse } from "@/kernel/http";
import * as profile from "@/modules/profile/public";
import { container } from "@/server/container";
import { enforceUserRate, requireIdentity } from "@/server/request-context";

/**
 * PROF-07 GET /api/app/exports/{exportId} (FR-132, AC-FR-132-1/3). The client polls while
 * `status` is `running`; a foreign or malformed id answers `not_found` identically.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ exportId: string }> },
): Promise<Response> {
  return handleRoute(async (requestId) => {
    const c = container();
    const identity = await requireIdentity(request, c);
    await enforceUserRate(c, identity, "read");

    const { exportId } = await context.params;
    if (!isUuid(exportId)) throw new AppError("not_found");

    const view = await profile.getExport(c.database, identity.userId, exportId);
    return jsonResponse(200, view, requestId);
  });
}