import { handleRoute, jsonResponse } from "@/kernel/http";
import { getTotalsBySubject } from "@/modules/analytics/public";
import { container } from "@/server/container";
import { enforceUserRate, requireIdentity, statsRequest } from "@/server/request-context";

/**
 * STAT-04 GET /api/app/stats/by-subject (FR-083): minutes and whole-percent share per
 * subject. Archived subjects stay in the list with `archived: true` so the UI can label
 * them (AC-FR-083-2, BR-029); the shares sum to exactly 100 when minutes exist.
 */
export async function GET(request: Request): Promise<Response> {
  return handleRoute(async (requestId) => {
    const c = container();
    const identity = await requireIdentity(request, c);
    await enforceUserRate(c, identity, "heavy");

    const { database, userId, range } = await statsRequest(request, c, identity);
    const bySubject = await getTotalsBySubject(database, userId, range);
    return jsonResponse(200, bySubject, requestId);
  });
}