import { handleRoute, jsonResponse } from "@/kernel/http";
import { getGoalHitRate } from "@/modules/analytics/public";
import { container } from "@/server/container";
import { enforceUserRate, requireIdentity, statsRequest } from "@/server/request-context";

/**
 * STAT-05 GET /api/app/stats/goal-hit-rate (FR-084): days whose goal was met out of the
 * eligible days, each judged against the target in force on it (BR-015). A range with no
 * eligible day answers `noData`, never 0 percent (AC-FR-084-4).
 */
export async function GET(request: Request): Promise<Response> {
  return handleRoute(async (requestId) => {
    const c = container();
    const identity = await requireIdentity(request, c);
    await enforceUserRate(c, identity, "heavy");

    const { database, userId, range, context } = await statsRequest(request, c, identity);
    const rate = await getGoalHitRate(database, userId, range, context);
    return jsonResponse(200, rate, requestId);
  });
}