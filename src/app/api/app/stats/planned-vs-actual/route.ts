import { handleRoute, jsonResponse } from "@/kernel/http";
import { getPlannedVsActual } from "@/modules/analytics/public";
import { container } from "@/server/container";
import { enforceUserRate, requireIdentity, statsRequest } from "@/server/request-context";

/**
 * STAT-06 GET /api/app/stats/planned-vs-actual (FR-085): planned and actual minutes side
 * by side per day, subject and plan entry with the signed variance (BR-002, BR-004).
 * Planned and actual are computed independently and never merged.
 */
export async function GET(request: Request): Promise<Response> {
  return handleRoute(async (requestId) => {
    const c = container();
    const identity = await requireIdentity(request, c);
    await enforceUserRate(c, identity, "heavy");

    const { database, userId, range } = await statsRequest(request, c, identity);
    const comparison = await getPlannedVsActual(database, userId, range);
    return jsonResponse(200, comparison, requestId);
  });
}