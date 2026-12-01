import { AppError } from "@/kernel/errors";
import { assertSameOrigin, handleRoute, jsonResponse, readJson } from "@/kernel/http";
import * as auth from "@/modules/auth/public";
import * as profile from "@/modules/profile/public";
import { container } from "@/server/container";
import {
  clearedSessionCookie,
  deleteAccountSchema,
  enforceUserRate,
  requireIdentity,
} from "@/server/request-context";

/**
 * PROF-04 POST /api/app/account/deletion (FR-007, EC-019, NFR-031).
 *
 * Blocks the account at once: the transaction sets `deletion_requested_at`, revokes every
 * session and writes the purge event, so the response clears the session cookie and the
 * request is the last authenticated call. The purge itself runs in the worker.
 *
 * A password account proves with its password; a Google-only account proves with a fresh
 * Google ID token whose subject must be the stored provider link. Any bad proof is
 * `invalid_credentials` and changes nothing (AC-FR-007-3).
 */
export async function POST(request: Request): Promise<Response> {
  return handleRoute(async (requestId) => {
    const c = container();
    assertSameOrigin(request, c.appOrigin);
    const identity = await requireIdentity(request, c);
    await enforceUserRate(c, identity, "delete");

    const input = await readJson(request, deleteAccountSchema);

    let verifiedReauthSubject: string | undefined;
    if (input.reauthToken !== undefined) {
      if (c.google === null) throw new AppError("invalid_credentials");
      try {
        const reauth = await auth.verifyIdToken(c.google, input.reauthToken, {
          fetch,
          now: () => new Date(),
        });
        if (!reauth.emailVerified) throw new AppError("invalid_credentials");
        verifiedReauthSubject = reauth.subject;
      } catch {
        // A malformed, expired or foreign token is a failed proof, not a server fault.
        throw new AppError("invalid_credentials");
      }
    }

    const requestedAt = await c.database.transaction(async (tx) =>
      profile.requestAccountDeletion(
        tx,
        identity.userId,
        {
          confirmation: input.confirmation,
          ...(input.password !== undefined ? { password: input.password } : {}),
          ...(input.reauthToken !== undefined ? { reauthToken: input.reauthToken } : {}),
        },
        new Date(),
        {
          verifyPassword: auth.verifyPassword,
          ...(verifiedReauthSubject !== undefined ? { verifiedReauthSubject } : {}),
        },
      ),
    );

    return jsonResponse(202, { requestedAt }, requestId, {
      "set-cookie": clearedSessionCookie(c),
    });
  });
}