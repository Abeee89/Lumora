/**
 * NFR-062: every numeric default lives here and nowhere else.
 *
 * Values marked PROPOSED are not owner-approved (PRD section 10, OPEN-DECISIONS.md
 * section F). Changing one here changes every reader of it; do not copy a literal
 * into a module.
 */

/** PROPOSED (PRD U-1..U-9 and the NFR thresholds). */
export const config = {
  auth: {
    passwordMinLength: 10, // NFR-011
    lockoutFailureThreshold: 5, // NFR-012
    lockoutMinutes: 15, // NFR-012
    sessionLifetimeDays: 30, // NFR-013
    revocationMaxSeconds: 60, // NFR-013
    auditRetentionDays: 90, // M02 job
    minimumAge: 16, // PROPOSED: U-6
    resetTokenMinutes: 60, // FR-005
    sessionCookieName: "__Host-lumora_session", // API-SECURITY 1.1
    devSessionCookieName: "lumora_session", // API-SECURITY 1.1, HTTP local development
    /** PROPOSED: a conservative email bound; the dictionary fixes no maximum. */
    emailMaxLength: 254,
    displayNameMaxLength: 50, // DATA-DICTIONARY user_profiles.display_name
  },
  session: {
    /** BR-008: anything under one minute is discarded. */
    minimumMinutes: 1,
    /** FR-042 manual entry range. */
    manualMinMinutes: 5,
    manualMaxMinutes: 480,
  },
  /**
   * FR-010: a fixed palette of exactly 10 colours. The keys are what `subjects.color`
   * stores and what the API validates against; the labels are the visible names of the
   * swatch picker. The light and dark values of COLOR-TYPOGRAPHY section 6 live in
   * `app/globals.css` as the `--subject-*` tokens, the only place a hex value may sit.
   */
  subjects: {
    nameMaxLength: 100, // DATA-DICTIONARY subjects.name
    palette: [
      { key: "teal", label: "Teal" },
      { key: "red", label: "Red" },
      { key: "blue", label: "Blue" },
      { key: "brown", label: "Brown" },
      { key: "violet", label: "Violet" },
      { key: "green", label: "Green" },
      { key: "plum", label: "Plum" },
      { key: "slate", label: "Slate" },
      { key: "rust", label: "Rust" },
      { key: "cyan", label: "Cyan" },
    ],
  },
  topics: {
    nameMaxLength: 150, // DATA-DICTIONARY topics.name
    /** BR-024 weight range. */
    weightMin: 1,
    weightMax: 5,
    /** FR-017: a pasted list of more than this many non-blank lines is rejected. */
    bulkMaxLines: 200,
  },
  exams: {
    /** DATA-DICTIONARY exams.title. */
    titleMaxLength: 200,
    /** API-CONVENTIONS section 4: the archived exam list page size. */
    archivePageSize: 50,
    archiveMaxPageSize: 100,
  },
  todos: {
    /** DATA-DICTIONARY todos.title. */
    titleMaxLength: 200,
    /** API-CONVENTIONS section 4: the to-do list page size (FR-095, NFR-002). */
    pageSize: 50,
    maxPageSize: 100,
  },
  notes: {
    /** DATA-DICTIONARY notes.title. */
    titleMaxLength: 200,
    /** DATA-DICTIONARY notes.body (AC-FR-100-4). */
    bodyMaxLength: 100000,
    /** NOTE-01: list page size (API-CONVENTIONS section 4). */
    pageSize: 50,
    maxPageSize: 100,
    /** NOTE-01: the list carries the first characters of the body only. */
    previewLength: 200,
    /** FR-102: autosave after this long without typing (PROPOSED interval). */
    autosaveDelayMs: 5000,
  },
  timer: {
    /** BR-009 defaults. */
    focusMinutes: 25,
    breakMinutes: 5,
    longBreakMinutes: 15,
    cyclesBeforeLongBreak: 4,
    /** BR-007: a stopped Pomodoro only counts as completed after this much focus. */
    completedFocusMinMinutes: 5,
    /** BR-006: auto-close after this much silence, at the last heartbeat. */
    idleCloseMinutes: 30,
    heartbeatSeconds: 60,
    /** FR-059 convergence targets. */
    pollSeconds: 3,
    refreshRecoveryMs: 2000,
    actionAckMs: 200, // NFR-004
  },
  goal: {
    /** BR-013. */
    defaultMinutes: 120,
    minMinutes: 5,
    maxMinutes: 1440,
  },
  plan: {
    /** FR-031. */
    minDurationMinutes: 5,
    maxDurationMinutes: 480,
    /** API-CONVENTIONS section 5: a plan list range spans at most 93 days (FR-037). */
    maxRangeDays: 93,
    overlapGridMinutes: 15, // P2-06
  },
  statistics: {
    maxRangeMonths: 24, // FR-086
    performanceBudgetMs: 1000, // NFR-003
    /** PROPOSED (FR-086): the default view is the last 30 local days. */
    defaultRangeDays: 30,
    /** FR-087: fewer than this many days with study data shows the empty state. */
    emptyStateMinDays: 3,
  },
  dashboard: {
    /** FR-022: the next three planned entries, earliest first. */
    planEntries: 3,
    /** A-2: the exam countdown strip shows the next three upcoming exams. */
    upcomingExams: 3,
    /** A-2: due and overdue to-dos share one card, bounded by one list page (FR-023). */
    todos: 20,
    /** FR-024: the trailing window of the seven-day card. */
    weekDays: 7,
  },
  idempotency: {
    /** R8. */
    retentionDays: 7,
    /**
     * PROPOSED: how long a reserved key blocks a duplicate request before it is treated
     * as abandoned (API-CONVENTIONS section 7 keeps `Retry-After` at 1 second).
     */
    reservationSeconds: 30,
  },
  outbox: {
    relayIntervalSeconds: 5,
    relayBatchSize: 100,
    retentionDays: 7,
  },
  jobs: {
    /** BACKGROUND-JOBS section 2: one queue per recurring job, scheduled by cron in UTC. */
    authCleanupQueue: "auth_cleanup",
    /** PROPOSED: 03:00 UTC daily; the spec fixes the cadence, not the hour. */
    authCleanupCron: "0 3 * * *",
    /** BACKGROUND-JOBS section 2: "Exam auto-archive" (FR-124), hourly in UTC. */
    examAutoArchiveQueue: "exam_auto_archive",
    examAutoArchiveCron: "0 * * * *",
    /** BACKGROUND-JOBS section 2: "Timer idle auto-close" (FR-047), every minute in UTC. */
    timerIdleCloseQueue: "timer_idle_close",
    timerIdleCloseCron: "* * * * *",
    /** BACKGROUND-JOBS section 2: "Export file expiry" (FR-130..132), hourly in UTC. */
    exportExpiryQueue: "export_file_expiry",
    exportExpiryCron: "0 * * * *",
    /** BACKGROUND-JOBS section 2: "Account purge" (FR-007), daily in UTC. */
    accountPurgeQueue: "account_purge",
    accountPurgeCron: "0 4 * * *",
    /** Daily backstop for the event-driven purge (the event queue cannot also be a cron). */
    accountPurgeSweepQueue: "account_purge_sweep",
    /** BACKGROUND-JOBS section 2: "Backup re-purge after restore" (NFR-104), manual. */
    backupRepurgeQueue: "backup_repurge",
    /** BACKGROUND-JOBS section 2: "Export generation", event on export request. */
    exportGenerationQueue: "export_generation",
  },
  rateLimit: {
    windowSeconds: 60, // API-CONVENTIONS section 10
    publicApiPerMinute: 60, // PROPOSED: U-9
    readPerUserPerMinute: 300,
    heavyPerUserPerMinute: 30, // RL-HEAVY: statistics, calendar, exports, bulk topics
    timerPerUserPerMinute: 120, // RL-TIMER: timer polling, heartbeat and commands
    writePerUserPerMinute: 120,
    signInPerIpPerMinute: 10,
    signUpPerIpPerMinute: 5,
    resetPerIpPerMinute: 5,
    resetPerEmailPerMinute: 3,
    deletePerUserPerMinute: 5,
  },
  export: {
    /** PROPOSED: OD-M16. */
    lifetimeHours: 48,
    maxSessionsPerExport: 10_000, // NFR-005
  },
  phase2: {
    dailyReviewLimit: 50, // PROPOSED: U-3
    groupMembershipCap: 20, // PROPOSED: U-3
  },
  http: {
    requestIdHeader: "x-request-id",
    maxBodyBytes: 512 * 1024, // API-CONVENTIONS section 2
  },
} as const;

export type AppConfig = typeof config;