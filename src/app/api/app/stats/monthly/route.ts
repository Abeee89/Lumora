import { handleRoute, jsonResponse } from "@/kernel/http";
import { getMonthlyTotals } from "@/modules/analytics/public";
import { container } from "@/server/container";
import { enforceUserRate, requireIdentity, statsRequest } from "@/server/request-context";

/**
 * STAT-03 GET /api/app/stats/monthly (FR-082): minutes per calendar month over the range,
 * zero-filled, with the month in progress labelled `current` and showing minutes to date
 * (AC-FR-082-3).
 */
export async function GET(request: Request): Promise<Response> {
  return handleRoute(async (requestId) => {
    const c = container();
    const identity = await requireIdentity(request, c);
    await enforceUserRate(c, identity, "heavy");

    const { database, userId, range, context } = await statsRequest(request, c, identity);
    const monthly = await getMonthlyTotals(database, userId, range, context);
    return jsonResponse(200, monthly, requestId);
  });
}