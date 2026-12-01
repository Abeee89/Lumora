/**
 * M14 account deletion (FR-007, EC-019, BR-032, NFR-031, NFR-104): request orchestration
 * and the purge jobs. The User profile module owns the orchestration; every module that
 * owns user data registers a purge handler (MODULE-BOUNDARIES section 3) and the purge
 * job runs them in registration order, which the composition root orders to respect FK
 * NO ACTION edges (container.ts comments).
 *
 * A deletion request (PROF-04) blocks access at once: `deletion_requested_at` is set and
 * every session is revoked in the same transaction (AC-FR-007-1). The purge itself runs
 * in the worker: an event enqueued in that transaction triggers it immediately, and a
 * daily sweep catches anything the event missed (BACKGROUND-JOBS "Account purge").
 * Backups are handled by the manual re-purge job after a restore (NFR-104).
 */
import { config } from "../../kernel/config";
import type { Queryable } from "../../kernel/db";
import { AppError } from "../../kernel/errors";
import { appendOutboxEvent, type SqlExecutor } from "../../kernel/outbox";
import { purgeHandlers } from "../../kernel/registries";
import * as auth from "../auth/public";

/** PROF-04 body (API-SCHEMAS section 3 `DeleteAccountInput`). */
export interface DeleteAccountInput {
  password?: string | undefined;
  reauthToken?: string | undefined;
  confirmation: string;
}

/** The typed confirmation word the Danger area shows (FR-007). */
export const DELETE_CONFIRMATION = "DELETE";

function asSqlExecutor(database: Queryable): SqlExecutor {
  return {
    async query<Row extends Record<string, unknown>>(text: string, values?: readonly unknown[]) {
      const rows = await database.query<Row>(text, values);
      return { rows };
    },
  };
}

export interface DeletionVerification {
  /** The Authentication module's credential check, injected by the route. */
  verifyPassword: (password: string, storedHash: string) => Promise<boolean>;
  /** The Google ID token subject the route already verified; absent when not supplied. */
  verifiedReauthSubject?: string | undefined;
}

/**
 * PROF-04 effect, run inside the route's transaction: verify the proof, then block the
 * account, revoke sessions and API keys, discard the timer, and record the request plus
 * the purge event. A wrong proof throws `invalid_credentials` and changes nothing
 * (AC-FR-007-3).
 *
 * The Google token signature is verified by the adapter (verifyIdToken), which passes the
 * subject in; this module only binds it to the stored provider link.
 */
export async function requestAccountDeletion(
  database: Queryable,
  userId: string,
  input: DeleteAccountInput,
  now: Date,
  verification: DeletionVerification,
): Promise<string> {
  if (input.confirmation !== DELETE_CONFIRMATION) {
    throw new AppError("validation_failed", {
      details: { fields: [{ path: "confirmation", rule: "mismatch" }] },
    });
  }
  await verifyDeletionProof(database, userId, input, verification);

  await database.query(
    `UPDATE users SET deletion_requested_at = $2, updated_at = $3 WHERE id = $1`,
    [userId, now.toISOString(), now.toISOString()],
  );
  await auth.revokeAllSessions(database, userId, now);
  // EC-019: a running timer is discarded; there is no group membership table at MVP.
  await database.query("DELETE FROM timer_runs WHERE user_id = $1", [userId]);
  await database.query(
    `INSERT INTO account_deletion_log (user_id, requested_at) VALUES ($1, $2)
     ON CONFLICT (user_id) DO NOTHING`,
    [userId, now.toISOString()],
  );
  await appendOutboxEvent(asSqlExecutor(database), {
    jobName: config.jobs.accountPurgeQueue,
    idempotencyKey: `account.purge.${userId}`,
    payload: { userId },
  });
  return now.toISOString();
}

/**
 * Exactly one proof (API-SCHEMAS `DeleteAccountInput`): the credential password for a
 * password account, or the subject of a Google reauthentication for a Google account.
 */
async function verifyDeletionProof(
  database: Queryable,
  userId: string,
  input: DeleteAccountInput,
  verification: DeletionVerification,
): Promise<void> {
  if (input.password !== undefined && input.reauthToken !== undefined) {
    throw new AppError("validation_failed", {
      details: { fields: [{ path: "password", rule: "one_of" }] },
    });
  }
  if (input.password === undefined && input.reauthToken === undefined) {
    throw new AppError("validation_failed", {
      details: { fields: [{ path: "password", rule: "required" }] },
    });
  }

  const accounts = await database.query<{
    provider: string;
    password_hash: string | null;
    provider_account_id: string;
  }>(
    `SELECT provider, password_hash, provider_account_id FROM auth_accounts WHERE user_id = $1`,
    [userId],
  );

  if (input.password !== undefined) {
    const credential = accounts.find((row) => row.provider === "credential");
    if (credential?.password_hash === null || credential?.password_hash === undefined) {
      throw new AppError("invalid_credentials");
    }
    const ok = await verification.verifyPassword(input.password, credential.password_hash);
    if (!ok) throw new AppError("invalid_credentials");
    return;
  }

  const google = accounts.find((row) => row.provider === "google");
  if (google === undefined) throw new AppError("invalid_credentials");
  if (verification.verifiedReauthSubject === undefined) {
    throw new AppError("invalid_credentials");
  }
  if (verification.verifiedReauthSubject !== google.provider_account_id) {
    throw new AppError("invalid_credentials");
  }
}

/**
 * Worker account purge: run every registered purge handler, then delete the user and
 * mark the deletion log row purged, in one transaction (BACKGROUND-JOBS section 3). The
 * event key `account.purge.<userId>` makes a replay a no-op at the queue.
 */
export async function purgeAccount(
  database: Queryable,
  userId: string,
  now: Date,
): Promise<{ purged: boolean }> {
  const pending = await database.query<{ user_id: string }>(
    `SELECT user_id FROM account_deletion_log WHERE user_id = $1 AND purged_at IS NULL`,
    [userId],
  );
  if (pending.length === 0) return { purged: false };

  // Every module removes its own rows in registration order (the auth handler writes the
  // terminal audit event and deletes the user row). The direct delete below is the guard
  // for a composition that registered no auth handler.
  for (const [, handler] of purgeHandlers.entries()) {
    await handler(userId);
  }
  await database.query("DELETE FROM users WHERE id = $1", [userId]);
  await database.query(
    `UPDATE account_deletion_log SET purged_at = $2 WHERE user_id = $1`,
    [userId, now.toISOString()],
  );
  return { purged: true };
}

/**
 * Daily sweep (BACKGROUND-JOBS "Account purge", cron daily): any account whose 30-day
 * grace has passed, whether or not its event ran. Completes the purge within 30 days
 * (AC-FR-007-2, NFR-031).
 */
export async function sweepExpiredDeletions(database: Queryable, now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const rows = await database.query<{ user_id: string }>(
    `SELECT user_id FROM account_deletion_log
      WHERE purged_at IS NULL AND requested_at < $1`,
    [cutoff.toISOString()],
  );
  for (const row of rows) {
    await purgeAccount(database, row.user_id, now);
  }
  return rows.length;
}

/** Scheduled job: the daily account-purge sweep (BACKGROUND-JOBS section 2). */
export const accountPurgeJob = {
  name: config.jobs.accountPurgeSweepQueue,
  cron: config.jobs.accountPurgeCron,
  run: (database: Queryable, now: Date) => sweepExpiredDeletions(database, now),
};

/**
 * Backup re-purge (BACKGROUND-JOBS "Backup re-purge after restore", manual, NFR-104):
 * after a restore, every deletion row still lacking `purged_at` is purged again before
 * service resumes. Runbook-triggered; the event key is the restore identifier.
 */
export async function repurgeAfterRestore(
  database: Queryable,
  restoreId: string,
): Promise<void> {
  await appendOutboxEvent(asSqlExecutor(database), {
    jobName: config.jobs.backupRepurgeQueue,
    idempotencyKey: `backup.repurge.${restoreId}`,
    payload: { restoreId },
  });
}

/** The manual re-purge effect: all rows with `purged_at IS NULL`. */
export async function runBackupRepurge(database: Queryable, now: Date): Promise<number> {
  const rows = await database.query<{ user_id: string }>(
    `SELECT user_id FROM account_deletion_log WHERE purged_at IS NULL`,
  );
  let count = 0;
  for (const row of rows) {
    await purgeAccount(database, row.user_id, now);
    count += 1;
  }
  return count;
}
