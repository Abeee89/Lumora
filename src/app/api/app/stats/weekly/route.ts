import { handleRoute, jsonResponse } from "@/kernel/http";
import { getWeeklyTotals } from "@/modules/analytics/public";
import { container } from "@/server/container";
import { enforceUserRate, requireIdentity, statsRequest } from "@/server/request-context";

/**
 * STAT-02 GET /api/app/stats/weekly (FR-081): minutes per Monday-start week over the
 * range, zero-filled, with a first or last week that reaches outside the range marked
 * partial. Sums the daily allocations, so the two totals always agree.
 */
export async function GET(request: Request): Promise<Response> {
  return handleRoute(async (requestId) => {
    const c = container();
    const identity = await requireIdentity(request, c);
    await enforceUserRate(c, identity, "heavy");

    const { database, userId, range } = await statsRequest(request, c, identity);
    const weekly = await getWeeklyTotals(database, userId, range);
    return jsonResponse(200, weekly, requestId);
  });
}