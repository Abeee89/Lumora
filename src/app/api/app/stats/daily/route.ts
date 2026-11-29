import { handleRoute, jsonResponse } from "@/kernel/http";
import { getDailyTotals } from "@/modules/analytics/public";
import { container } from "@/server/container";
import { enforceUserRate, requireIdentity, statsRequest } from "@/server/request-context";

/**
 * STAT-01 GET /api/app/stats/daily (FR-080, FR-086, FR-088): total minutes per frozen
 * local day over the range, zero-filled, with the manual part shown separately. The page
 * decides its empty state from the days with minutes above 0 (FR-087).
 */
export async function GET(request: Request): Promise<Response> {
  return handleRoute(async (requestId) => {
    const c = container();
    const identity = await requireIdentity(request, c);
    await enforceUserRate(c, identity, "heavy");

    const { database, userId, range } = await statsRequest(request, c, identity);
    const daily = await getDailyTotals(database, userId, range);
    return jsonResponse(200, daily, requestId);
  });
}