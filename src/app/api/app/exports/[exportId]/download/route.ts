import { isUuid } from "@/kernel/crypto";
import { AppError } from "@/kernel/errors";
import { handleRoute } from "@/kernel/http";
import * as profile from "@/modules/profile/public";
import { container } from "@/server/container";
import { enforceUserRate, requireIdentity } from "@/server/request-context";

/**
 * PROF-08 GET /api/app/exports/{exportId}/download (FR-130..132, AC-FR-132-4, NFR-032).
 *
 * The file is streamed only after the owner and expiry check (module `readExportFile`),
 * never through a public or pre-signed URL. A `running` export is `export_not_ready`; a
 * failed, expired or foreign one is `not_found`. The store is the local adapter for now.
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ exportId: string }> },
): Promise<Response> {
  return handleRoute(async () => {
    const c = container();
    const identity = await requireIdentity(request, c);
    await enforceUserRate(c, identity, "read");

    const { exportId } = await context.params;
    if (!isUuid(exportId)) throw new AppError("not_found");

    const file = await profile.readExportFile(
      c.database,
      profile.configuredExportFileStore(),
      identity.userId,
      exportId,
      new Date(),
    );

    const isCsv = file.format === "csv";
    return new Response(file.bytes as BodyInit, {
      status: 200,
      headers: {
        "content-type": isCsv ? "application/zip" : "application/json",
        "content-disposition": `attachment; filename="lumora-export-${exportId}.${isCsv ? "zip" : "json"}"`,
        "content-length": String(file.bytes.byteLength),
        "x-content-type-options": "nosniff",
        "cache-control": "no-store",
      },
    });
  });
}