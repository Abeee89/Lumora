-- M11 notes (MILESTONES.md M11; DATA-DICTIONARY.md section 9).
-- A note is markdown attached to a subject and optionally to one topic of that subject
-- (FR-100). The body is stored exactly as typed and is never sanitized on write (ADR-007);
-- rendering sanitizes at display time (FR-101, NFR-015). The composite foreign keys are
-- NO ACTION: subjects and topics are archived, never deleted (BR-029), so a note hides
-- with an archived subject and returns unchanged when the subject is restored (FR-104).

CREATE TABLE IF NOT EXISTS notes (
  id         uuid        PRIMARY KEY,
  user_id    uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  subject_id uuid        NOT NULL,
  topic_id   uuid,
  title      text        NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  body       text        NOT NULL DEFAULT '' CHECK (char_length(body) <= 100000),
  version    integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- Composite FK pattern (DATABASE-CONSTRAINTS section 6): a note can never point at
  -- another user's subject or topic (NFR-016, NFR-092).
  CONSTRAINT fk_notes_subject_user FOREIGN KEY (subject_id, user_id)
    REFERENCES subjects (id, user_id) ON DELETE NO ACTION,
  -- The composite key also enforces "the topic belongs to the note's subject".
  CONSTRAINT fk_notes_topic_subject FOREIGN KEY (topic_id, subject_id)
    REFERENCES topics (id, subject_id) ON DELETE NO ACTION
);

-- NOTE-01 order is `updatedAt` descending, then `id` descending (API-ENDPOINTS 3.10).
CREATE INDEX IF NOT EXISTS ix_notes_user_updated
  ON notes (user_id, updated_at DESC, id DESC);
-- The composite foreign key checks on subjects and topics use these too (R4).
CREATE INDEX IF NOT EXISTS ix_notes_subject ON notes (subject_id);
CREATE INDEX IF NOT EXISTS ix_notes_topic ON notes (topic_id) WHERE topic_id IS NOT NULL;